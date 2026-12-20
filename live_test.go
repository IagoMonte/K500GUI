package main

import (
	"errors"
	"os"
	"reflect"
	"strings"
	"testing"

	"github.com/IagoMonte/K500GUI/internal/flashmap"
	"github.com/IagoMonte/K500GUI/internal/hardware"
	"github.com/IagoMonte/K500GUI/internal/livesvc"
	"github.com/IagoMonte/K500GUI/internal/pack"
)

// fakeLive é o serviço de live: anota no log compartilhado o que o app pediu e, no Send, o conteúdo do arquivo entregue.
type fakeLive struct {
	log      *[]string
	sendErrs []error // uma por chamada de Send; acabando, devolve nil
	stopErr  error
	file     []byte
	status   livesvc.Status
}

func (f *fakeLive) Ensure() error { *f.log = append(*f.log, "live:ensure"); return nil }
func (f *fakeLive) Send(path string) error {
	*f.log = append(*f.log, "live:send")
	f.file, _ = os.ReadFile(path)
	if len(f.sendErrs) == 0 {
		return nil
	}
	err := f.sendErrs[0]
	f.sendErrs = f.sendErrs[1:]
	return err
}
func (f *fakeLive) Stop() error                     { *f.log = append(*f.log, "live:stop"); return f.stopErr }
func (f *fakeLive) Status() (livesvc.Status, error) { return f.status, nil }

// logUSB é o USB que grava a ordem das escritas no mesmo log do serviço de live.
type logUSB struct{ log *[]string }

func (l logUSB) Control(flashmap.Transfer) error { *l.log = append(*l.log, "usb:write"); return nil }

// logSession é a sessão USB de sempre, só que o teclado grava a ordem das escritas no log.
func logSession(log *[]string) *usbSession {
	d := newEnv().depsFor()
	d.newDirect = func() hardware.Transport { return logUSB{log} }
	return newUSBSession(d)
}

func liveApp(t *testing.T) (*App, *fakeLive, *[]string) {
	t.Helper()
	log := &[]string{}
	a := testApp(t)
	f := &fakeLive{log: log}
	a.live = f
	return a, f, log
}

var oneFrame = []map[string][3]int{{"W": {255, 0, 0}}, {"A": {0, 0, 255}}}

// Intenção: o que o usuário vê no preview é o que vai ao teclado: o app recebe as cores sRGB por tecla, traduz (Go) e entrega
// ao serviço um arquivo que ele consegue ler de volta, com a mesma taxa e os mesmos quadros.
func TestLiveSendEntregaOsQuadrosTraduzidosAoServico(t *testing.T) {
	a, f, log := liveApp(t)
	if err := a.LiveSend("60%", 24, oneFrame); err != nil {
		t.Fatal(err)
	}
	if got := strings.Join(*log, ","); got != "live:ensure,live:send" {
		t.Fatalf("ordem: %s", got)
	}
	fps, pk, err := pack.DecodeLiveFrames(f.file)
	if err != nil || fps != 24 || len(pk) != 2 {
		t.Fatalf("arquivo entregue: fps=%d quadros=%d err=%v", fps, len(pk), err)
	}
	want, _ := pack.LivePacket("60%", pack.LiveFrame{"W": {R: 255}})
	if string(pk[0]) != string(want) {
		t.Error("o quadro 0 não é a tradução do W vermelho")
	}
}

// Intenção: erro alto e antes de tudo. Quadros que o teclado não entende não podem chegar ao serviço nem iniciá-lo.
func TestLiveSendRecusaQuadrosInvalidosSemTocarNoServico(t *testing.T) {
	a, _, log := liveApp(t)
	for name, c := range map[string]struct {
		fps    int
		frames []map[string][3]int
	}{
		"tecla inexistente":   {30, []map[string][3]int{{"NAO_EXISTE": {1, 2, 3}}}},
		"canal fora da faixa": {30, []map[string][3]int{{"W": {256, 0, 0}}}},
		"canal negativo":      {30, []map[string][3]int{{"W": {0, -1, 0}}}},
		"fps zero":            {0, oneFrame},
		"sem quadros":         {30, nil},
	} {
		if err := a.LiveSend("60%", c.fps, c.frames); err == nil {
			t.Errorf("%s: devia ser recusado", name)
		}
	}
	if len(*log) != 0 {
		t.Errorf("o serviço não devia ser tocado: %v", *log)
	}
}

// Intenção: o serviço roda como o usuário e precisa da regra udev. Sem ela o app conduz o usuário pelo mesmo modal do Aplicar
// e tenta de novo, em vez de só mostrar um erro seco.
func TestLiveSendSemPermissaoPedeARegraETentaDeNovo(t *testing.T) {
	a, f, log := liveApp(t)
	e := newEnv()
	e.answer = choicePermanent
	a.usb = e.session()
	f.sendErrs = []error{&livesvc.Rejected{Msg: "sem permissão para o teclado (regra udev)"}}
	if err := a.LiveSend("60%", 30, oneFrame); err != nil {
		t.Fatal(err)
	}
	if e.installed != 1 || len(e.asked) != 1 {
		t.Errorf("devia perguntar e instalar a regra uma vez: instalou %d, perguntou %d", e.installed, len(e.asked))
	}
	if got := strings.Join(*log, ","); got != "live:ensure,live:send,live:send" {
		t.Errorf("devia tentar de novo depois da regra: %s", got)
	}
}

// O udev aplica a regra de forma assíncrona: logo depois de instalar, as primeiras tentativas ainda falham.
func TestLiveSendEsperaOUdevAplicarARegra(t *testing.T) {
	a, f, log := liveApp(t)
	e := newEnv()
	e.answer = choicePermanent
	a.usb = e.session()
	perm := &livesvc.Rejected{Msg: "sem permissão para o teclado (regra udev)"}
	f.sendErrs = []error{perm, perm, perm} // 1ª tentativa + 2 repetições ainda negadas; a 4ª passa
	if err := a.LiveSend("60%", 30, oneFrame); err != nil {
		t.Fatalf("devia insistir até o udev liberar: %v", err)
	}
	if n := strings.Count(strings.Join(*log, ","), "live:send"); n != 4 {
		t.Errorf("esperava 4 envios, houve %d", n)
	}
}

func TestLiveSendPermissaoNegadaVoltaOErro(t *testing.T) {
	a, f, log := liveApp(t)
	e := newEnv()
	e.answer = choiceCancel
	a.usb = e.session()
	f.sendErrs = []error{&livesvc.Rejected{Msg: "sem permissão para o teclado (regra udev)"}}
	if err := a.LiveSend("60%", 30, oneFrame); err == nil {
		t.Fatal("cancelar o modal devia dar erro")
	}
	if len(*log) != 2 {
		t.Errorf("sem permissão não devia insistir: %v", *log)
	}
}

// Só "Só desta vez" (helper elevado do app) não ajuda o serviço, que é outro processo: o erro tem de dizer isso.
func TestLiveSendPermissaoTemporariaNaoBastaEExplica(t *testing.T) {
	a, f, _ := liveApp(t)
	e := newEnv()
	e.answer = choiceTemporary
	a.usb = e.session()
	perm := &livesvc.Rejected{Msg: "sem permissão para o teclado (regra udev)"}
	f.sendErrs = []error{perm, perm, perm, perm, perm, perm, perm, perm, perm, perm, perm, perm}
	err := a.LiveSend("60%", 30, oneFrame)
	if err == nil || !strings.Contains(err.Error(), "permanente") {
		t.Fatalf("devia explicar que o live precisa da regra permanente: %v", err)
	}
}

// Outros erros do serviço (teclado desplugado, arquivo recusado) vão direto ao usuário, sem modal de permissão.
func TestLiveSendOutroErroNaoAbreOModal(t *testing.T) {
	a, f, _ := liveApp(t)
	e := newEnv()
	a.usb = e.session()
	f.sendErrs = []error{&livesvc.Rejected{Msg: "teclado 258a:0049 não encontrado"}}
	err := a.LiveSend("60%", 30, oneFrame)
	if err == nil || !strings.Contains(err.Error(), "não encontrado") || len(e.asked) != 0 {
		t.Fatalf("err=%v perguntou=%d", err, len(e.asked))
	}
}

// Intenção central do usuário: o Aplicar para o live ANTES de gravar, para nunca disputar o teclado.
func TestApplyParaOLiveAntesDeGravarNoTeclado(t *testing.T) {
	a, _, log := liveApp(t)
	a.usb = logSession(log)
	if _, err := a.Apply(a.InitialState(), 0); err != nil {
		t.Fatal(err)
	}
	if len(*log) < 2 || (*log)[0] != "live:stop" || (*log)[1] != "usb:write" {
		t.Fatalf("o live tem de parar antes da primeira escrita: %v", *log)
	}
}

// Decisão do usuário: depois do Aplicar o live NÃO volta sozinho (o perfil novo foi escolha dele).
func TestApplyNaoRetomaOLive(t *testing.T) {
	a, _, log := liveApp(t)
	a.usb = logSession(log)
	if _, err := a.Apply(a.InitialState(), 0); err != nil {
		t.Fatal(err)
	}
	for _, l := range *log {
		if l == "live:send" || l == "live:ensure" {
			t.Fatalf("o Aplicar não pode tocar nem iniciar o live: %v", *log)
		}
	}
}

// Se não deu para liberar o teclado, gravar daria conflito: falha alto e não escreve nada.
func TestApplyComFalhaAoPararOLiveNaoGrava(t *testing.T) {
	a, f, log := liveApp(t)
	a.usb = logSession(log)
	f.stopErr = errors.New("sem resposta do serviço")
	if _, err := a.Apply(a.InitialState(), 0); err == nil || !strings.Contains(err.Error(), "live") {
		t.Fatalf("devia falhar dizendo que o live não parou: %v", err)
	}
	for _, l := range *log {
		if l == "usb:write" {
			t.Fatal("gravou no teclado com o live ainda de pé")
		}
	}
	if reflect.DeepEqual(a.Applied(), a.InitialState()) == false {
		t.Error("falha não pode marcar como aplicado")
	}
}

func TestLiveStopEStatusPassamPeloServico(t *testing.T) {
	a, f, log := liveApp(t)
	f.status = livesvc.Status{Running: true, State: "playing", Frames: 5}
	if err := a.LiveStop(); err != nil || (*log)[0] != "live:stop" {
		t.Fatalf("%v %v", err, *log)
	}
	if st := a.LiveStatus(); !st.Running || st.State != "playing" {
		t.Errorf("%+v", st)
	}
	semServico := testApp(t)
	if st := semServico.LiveStatus(); st.Running {
		t.Error("sem serviço configurado, Running=false")
	}
	if err := semServico.LiveStop(); err != nil {
		t.Errorf("sem serviço, parar não é erro: %v", err)
	}
}

// O comando que reabre o app vai para um `sh -c` na bandeja: espaços e aspas no caminho não podem quebrá-lo nem injetar nada.
func TestShellQuote(t *testing.T) {
	for in, want := range map[string]string{"/opt/k/K500GUI": `'/opt/k/K500GUI'`, "/a b/c": `'/a b/c'`, "/it's": `'/it'\''s'`} {
		if got := shellQuote(in); got != want {
			t.Errorf("%q -> %s, esperado %s", in, got, want)
		}
	}
}
