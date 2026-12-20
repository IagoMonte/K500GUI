package hardware

import (
	"bytes"
	"errors"
	"os"
	"strings"
	"testing"
	"time"

	"github.com/IagoMonte/K500GUI/internal/flashmap"
)

// fakeTransport é o "USB": guarda o que o guard deixou passar.
type fakeTransport struct {
	sent   []flashmap.Transfer
	failAt int // 1-based; 0 = nunca falha
}

func (f *fakeTransport) Control(t flashmap.Transfer) error {
	f.sent = append(f.sent, t)
	if f.failAt != 0 && len(f.sent) == f.failAt {
		return errors.New("usb: pipe quebrado")
	}
	return nil
}

type clock struct{ t time.Time }

func (c *clock) now() time.Time { return c.t }

func hexFile(t *testing.T, name string) []byte {
	t.Helper()
	raw, err := os.ReadFile("../flashmap/testdata/" + name)
	if err != nil {
		t.Fatal(err)
	}
	b, err := flashmap.ParseHex(string(raw))
	if err != nil {
		t.Fatal(err)
	}
	return b
}

func newLink(t *testing.T) (*Link, *fakeTransport, *clock) {
	ft := &fakeTransport{}
	ck := &clock{t: time.Unix(1_000_000, 0)}
	return NewLinkWithClock(ft, ck.now), ft, ck
}

func fullProfile(t *testing.T) (km, co, ef []byte) {
	return hexFile(t, "Full_KEY_MAP.hex"), hexFile(t, "Full_RGB_COLOR.hex"), hexFile(t, "Full_RGB_EFFECT.hex")
}

// Intenção: um perfil válido vira EXATAMENTE 3 transferências 21/09, wValue 0305, interface 1,
// na ordem KEY_MAP, RGB_COLOR, RGB_EFFECT, com os bytes intactos.
func TestWriteProfileEnviaTresPacotesEmOrdem(t *testing.T) {
	l, ft, _ := newLink(t)
	km, co, ef := fullProfile(t)
	if err := l.WriteProfile(km, co, ef); err != nil {
		t.Fatal(err)
	}
	if len(ft.sent) != 3 {
		t.Fatalf("%d transferências, queria 3", len(ft.sent))
	}
	for i, want := range [][]byte{km, co, ef} {
		s := ft.sent[i]
		if s.BmRequestType != 0x21 || s.BRequest != 0x09 || s.WValue != 0x0305 || s.WIndex != 1 || !bytes.Equal(s.Data, want) {
			t.Errorf("transferência %d errada: %02x/%02x w=%#x i=%d", i, s.BmRequestType, s.BRequest, s.WValue, s.WIndex)
		}
	}
}

// Intenção: tudo ou nada. Se QUALQUER dos 3 pacotes é inválido, nenhum byte chega ao teclado
// (um perfil pela metade na flash é pior que nenhum).
func TestWriteProfileInvalidoNaoEnviaNada(t *testing.T) {
	km, co, ef := fullProfile(t)
	bad := func(b []byte, i int, v byte) []byte { c := append([]byte(nil), b...); c[i] = v; return c }
	cases := map[string][3][]byte{
		"keymap com endereço trocado":   {bad(km, 2, 0xe0), co, ef},
		"color com cmd de leitura":      {km, bad(co, 1, 0x83), ef},
		"effect truncado":               {km, co, ef[:1031]},
		"registro 08 (ajuste de tempo)": {bad(km, 12, 0x08), co, ef},
		"pacotes trocados":              {co, km, ef},
		"keymap nil":                    {nil, co, ef},
	}
	for name, c := range cases {
		l, ft, _ := newLink(t)
		if err := l.WriteProfile(c[0], c[1], c[2]); err == nil {
			t.Errorf("%s: aceitou", name)
		}
		if len(ft.sent) != 0 {
			t.Errorf("%s: %d transferências vazaram para o USB", name, len(ft.sent))
		}
	}
}

// Intenção: gravar a flash desgasta; nunca em loop. Uma segunda gravação logo em seguida é
// recusada sem tocar no USB, e libera depois do intervalo mínimo.
func TestWriteProfileLimitaFrequenciaDeGravacao(t *testing.T) {
	l, ft, ck := newLink(t)
	km, co, ef := fullProfile(t)
	if err := l.WriteProfile(km, co, ef); err != nil {
		t.Fatal(err)
	}
	ck.t = ck.t.Add(MinProfileInterval - time.Millisecond)
	err := l.WriteProfile(km, co, ef)
	if !errors.Is(err, ErrTooSoon) {
		t.Fatalf("queria ErrTooSoon, veio %v", err)
	}
	if len(ft.sent) != 3 {
		t.Fatalf("a gravação recusada enviou pacotes: %d", len(ft.sent))
	}
	ck.t = ck.t.Add(time.Millisecond)
	if err := l.WriteProfile(km, co, ef); err != nil {
		t.Fatalf("depois do intervalo deveria gravar: %v", err)
	}
	if len(ft.sent) != 6 {
		t.Fatalf("%d transferências, queria 6", len(ft.sent))
	}
}

// Intenção: falha no meio avisa quantos pacotes JÁ foram para a flash (perfil parcial) e
// não manda o resto. Uma falha também conta para o limite de frequência.
func TestWriteProfileFalhaNoMeioInformaParcial(t *testing.T) {
	l, ft, _ := newLink(t)
	ft.failAt = 2
	km, co, ef := fullProfile(t)
	err := l.WriteProfile(km, co, ef)
	var pe *PartialWriteError
	if !errors.As(err, &pe) {
		t.Fatalf("queria PartialWriteError, veio %v", err)
	}
	if pe.Written != 1 || pe.Total != 3 {
		t.Fatalf("parcial %d/%d, queria 1/3", pe.Written, pe.Total)
	}
	if len(ft.sent) != 2 {
		t.Fatalf("%d transferências, queria parar em 2", len(ft.sent))
	}
	if err := l.WriteProfile(km, co, ef); !errors.Is(err, ErrTooSoon) {
		t.Fatal("falha não contou para o limite de frequência")
	}
}

func liveFrame() []byte {
	f := make([]byte, 382)
	f[0] = 0x08
	return f
}

// Intenção: o quadro ao vivo (RAM) passa por 0308/382 B, é validado e NÃO sofre o limite da flash
// (a animação manda dezenas de quadros por segundo).
func TestSendLive(t *testing.T) {
	l, ft, _ := newLink(t)
	for i := 0; i < 50; i++ {
		if err := l.SendLive(liveFrame()); err != nil {
			t.Fatal(err)
		}
	}
	if len(ft.sent) != 50 || ft.sent[0].WValue != 0x0308 || len(ft.sent[0].Data) != 382 {
		t.Fatal("quadros ao vivo não foram enviados por 0308/382")
	}
	bad := liveFrame()
	bad[5] = 1 // tripla (0,0)
	if err := l.SendLive(bad); err == nil {
		t.Fatal("aceitou quadro com a tripla (0,0)")
	}
	if len(ft.sent) != 50 {
		t.Fatal("quadro inválido vazou para o USB")
	}
}

// Intenção: o quadro ao vivo nunca pode carregar um perfil (flash) e o perfil nunca vai pelo canal
// ao vivo: o caminho é decidido pela função chamada, não pelo conteúdo.
func TestCaminhosNaoSeCruzam(t *testing.T) {
	l, ft, _ := newLink(t)
	km, _, _ := fullProfile(t)
	if err := l.SendLive(km); err == nil {
		t.Fatal("SendLive aceitou um pacote de perfil")
	}
	if err := l.WriteProfile(liveFrame(), liveFrame(), liveFrame()); err == nil {
		t.Fatal("WriteProfile aceitou quadros ao vivo")
	}
	if len(ft.sent) != 0 {
		t.Fatal("algo vazou para o USB")
	}
}

func TestLinkSemTransporteFalhaAlto(t *testing.T) {
	l := NewLinkWithClock(nil, time.Now)
	km, co, ef := fullProfile(t)
	if err := l.WriteProfile(km, co, ef); err == nil || !strings.Contains(err.Error(), "transporte") {
		t.Fatalf("esperava erro de transporte ausente, veio %v", err)
	}
}

// Intenção: o que o chamador altera depois do envio não pode mudar o que já foi entregue ao USB.
func TestEnvioCopiaOsBytes(t *testing.T) {
	l, ft, _ := newLink(t)
	km, co, ef := fullProfile(t)
	want := append([]byte(nil), km...)
	_ = l.WriteProfile(km, co, ef)
	km[12] = 0xff
	if !bytes.Equal(ft.sent[0].Data, want) {
		t.Fatal("o transporte guardou a referência do chamador")
	}
}

// Falha de permissão/ausência no primeiro pacote significa que NADA chegou à flash: a tentativa
// não pode gastar o intervalo de 5 s, senão "conceder permissão e tentar de novo" cairia em ErrTooSoon.
func TestWriteProfileSemPermissaoNaoGastaOIntervalo(t *testing.T) {
	for _, cause := range []error{ErrPermission, ErrNoDevice} {
		ft := &errTransport{err: cause}
		ck := &clock{t: time.Unix(1_000_000, 0)}
		l := NewLinkWithClock(ft, ck.now)
		km, col, ef := hexFile(t, "Full_KEY_MAP.hex"), hexFile(t, "Full_RGB_COLOR.hex"), hexFile(t, "Full_RGB_EFFECT.hex")
		if err := l.WriteProfile(km, col, ef); !errors.Is(err, cause) {
			t.Fatalf("queria %v, veio %v", cause, err)
		}
		if err := l.WriteProfile(km, col, ef); errors.Is(err, ErrTooSoon) {
			t.Fatalf("%v: a tentativa que não chegou ao teclado consumiu o intervalo", cause)
		}
	}
}

// Já o erro no meio (pacote 2 de 3) é parcial: o intervalo vale, a flash pode ter sido tocada.
func TestWriteProfileErroNoMeioContinuaGastandoOIntervalo(t *testing.T) {
	l, ft, _ := newLink(t)
	ft.failAt = 2
	km, col, ef := hexFile(t, "Full_KEY_MAP.hex"), hexFile(t, "Full_RGB_COLOR.hex"), hexFile(t, "Full_RGB_EFFECT.hex")
	var pe *PartialWriteError
	if err := l.WriteProfile(km, col, ef); !errors.As(err, &pe) {
		t.Fatalf("queria PartialWriteError, veio %v", err)
	}
	if err := l.WriteProfile(km, col, ef); !errors.Is(err, ErrTooSoon) {
		t.Fatalf("queria ErrTooSoon, veio %v", err)
	}
}

// releaseTransport é um Transport que também libera o dispositivo; anota quantos pacotes já tinham saído quando foi liberado.
type releaseTransport struct {
	fakeTransport
	releasedAfter []int
}

func (r *releaseTransport) Release() { r.releasedAfter = append(r.releasedAfter, len(r.sent)) }

// Intenção: depois de gravar o perfil o app NÃO pode continuar segurando a interface 1 do teclado: o serviço de live (outro
// processo) precisa dela e receberia LIBUSB_ERROR_BUSY (visto no teclado, 2026-12-06). Libera uma vez, depois dos 3 pacotes.
func TestWriteProfileLiberaOTecladoDepoisDeGravar(t *testing.T) {
	tr := &releaseTransport{}
	l := NewLinkWithClock(tr, (&clock{t: time.Unix(1000, 0)}).now)
	if err := l.WriteProfile(fullProfile(t)); err != nil {
		t.Fatal(err)
	}
	if len(tr.releasedAfter) != 1 || tr.releasedAfter[0] != 3 {
		t.Fatalf("devia liberar uma vez, depois dos 3 pacotes: %v", tr.releasedAfter)
	}
}

// Falha no meio também libera: senão o erro deixaria o teclado preso ao app até fechar.
func TestWriteProfileLiberaOTecladoMesmoComFalha(t *testing.T) {
	tr := &releaseTransport{fakeTransport: fakeTransport{failAt: 2}}
	l := NewLinkWithClock(tr, (&clock{t: time.Unix(1000, 0)}).now)
	err := l.WriteProfile(fullProfile(t))
	if err == nil {
		t.Fatal("devia falhar no 2º pacote")
	}
	if len(tr.releasedAfter) != 1 {
		t.Fatalf("devia liberar mesmo com a falha: %v", tr.releasedAfter)
	}
}

// Perfil recusado (nada vai ao teclado) não abre nem libera nada.
func TestWriteProfileRecusadoNaoMexeNoTeclado(t *testing.T) {
	tr := &releaseTransport{}
	l := NewLinkWithClock(tr, (&clock{t: time.Unix(1000, 0)}).now)
	if err := l.WriteProfile([]byte{1, 2, 3}, []byte{1}, []byte{1}); err == nil {
		t.Fatal("perfil inválido devia ser recusado")
	}
	if len(tr.sent) != 0 || len(tr.releasedAfter) != 0 {
		t.Errorf("enviou %d e liberou %d", len(tr.sent), len(tr.releasedAfter))
	}
}

// O app para o live antes de gravar; se a gravação vai ser recusada pelo intervalo, não pode parar à toa.
func TestTooSoonAcompanhaOIntervaloDaFlash(t *testing.T) {
	now := time.Unix(1000, 0)
	l := NewLinkWithClock(nil, func() time.Time { return now })
	if l.TooSoon() {
		t.Fatal("antes de qualquer gravação não há o que esperar")
	}
	l.lastFlash = now
	if !l.TooSoon() {
		t.Error("logo depois de gravar deve recusar")
	}
	now = now.Add(MinProfileInterval)
	if l.TooSoon() {
		t.Error("passado o intervalo deve liberar")
	}
}

// Intenção: perfil com macro = 4 transferências na ordem MACROS, KEY_MAP, RGB_COLOR, RGB_EFFECT. Gravar a
// macro restaura o KEY_MAP de fábrica no teclado: se o KEY_MAP fosse antes, os vínculos sumiriam.
func TestWriteProfileComMacroGravaAMacroPrimeiro(t *testing.T) {
	l, ft, _ := newLink(t)
	km, co, ef := fullProfile(t)
	macro, err := flashmap.EncodeMacros([]flashmap.MacroSlot{{Cycles: 1, Events: []flashmap.MacroEvent{{Code: 4, Delay: 5}, {Code: 4, Release: true, Delay: 5}}}})
	if err != nil {
		t.Fatal(err)
	}
	if err := l.WriteProfileWithMacros(macro, km, co, ef); err != nil {
		t.Fatal(err)
	}
	if len(ft.sent) != 4 {
		t.Fatalf("%d transferências, queria 4", len(ft.sent))
	}
	for i, want := range [][]byte{macro, km, co, ef} {
		if !bytes.Equal(ft.sent[i].Data, want) {
			t.Errorf("transferência %d fora de ordem", i)
		}
	}
}

// Intenção: macro inválida (modo 01 = repete para sempre) nunca chega ao USB, nem os outros pacotes.
func TestWriteProfileRecusaMacroInvalidaSemEnviarNada(t *testing.T) {
	l, ft, _ := newLink(t)
	km, co, ef := fullProfile(t)
	macro, _ := flashmap.EncodeMacros([]flashmap.MacroSlot{{Cycles: 1, Events: []flashmap.MacroEvent{{Code: 4, Delay: 5}, {Code: 4, Release: true, Delay: 5}}}})
	macro[8] = 1
	if err := l.WriteProfileWithMacros(macro, km, co, ef); err == nil {
		t.Fatal("macro com modo 01 aceita")
	}
	if len(ft.sent) != 0 {
		t.Errorf("%d transferências saíram apesar da recusa", len(ft.sent))
	}
}
