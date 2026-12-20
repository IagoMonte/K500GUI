package main

import (
	"errors"
	"strings"
	"testing"
	"time"

	"github.com/IagoMonte/K500GUI/internal/flashmap"
	"github.com/IagoMonte/K500GUI/internal/hardware"
	"github.com/IagoMonte/K500GUI/internal/pack"
	"github.com/IagoMonte/K500GUI/internal/profile"
)

// gate é o USB direto: nega com ErrPermission até a "regra udev" ser instalada.
type gate struct {
	allowed bool
	absent  bool
	sent    []flashmap.Transfer
}

func (g *gate) Control(t flashmap.Transfer) error {
	if g.absent {
		return hardware.ErrNoDevice
	}
	if !g.allowed {
		return hardware.ErrPermission
	}
	g.sent = append(g.sent, t)
	return nil
}

type fakeHelper struct {
	sent   []flashmap.Transfer
	closed bool
}

func (h *fakeHelper) Control(t flashmap.Transfer) error { h.sent = append(h.sent, t); return nil }
func (h *fakeHelper) Close() error                      { h.closed = true; return nil }

// env monta o ambiente falso de uma sessão USB e conta o que o usuário foi levado a fazer.
type env struct {
	direct      *gate
	helper      *fakeHelper
	answer      string
	asked       []string // mensagens mostradas ao usuário
	installed   int
	installErr  error
	helperStart int
	helperErr   error
	ck          time.Time
}

func newEnv() *env { return &env{direct: &gate{}, helper: &fakeHelper{}, ck: time.Unix(2_000_000, 0)} }

func (e *env) session() *usbSession { return newUSBSession(e.depsFor()) }

func (e *env) depsFor() usbDeps {
	return (usbDeps{
		newDirect: func() hardware.Transport { return e.direct },
		ask: func(p permissionPrompt) (string, error) {
			e.asked = append(e.asked, p.Message+"\n"+p.Rule)
			return e.answer, nil
		},
		installRule: func() error {
			e.installed++
			if e.installErr == nil {
				e.direct.allowed = true // a regra udev passou a valer
			}
			return e.installErr
		},
		startHelper: func() (helperTransport, error) { e.helperStart++; return e.helper, e.helperErr },
		wait:        func(time.Duration) {},
		now:         func() time.Time { e.ck = e.ck.Add(10 * time.Second); return e.ck },
	})
}

func testPack(t *testing.T) pack.Packets {
	t.Helper()
	pk, err := pack.Build(profile.Initial(), 0)
	if err != nil {
		t.Fatal(err)
	}
	return pk
}

func (e *env) write(t *testing.T, s *usbSession) error {
	pk := testPack(t)
	return s.WriteProfile(pk.KeyMap, pk.Color, pk.Effect)
}

// Com permissão, o usuário nunca vê pergunta nenhuma: é o caminho normal depois da regra udev.
func TestUSBSessionComPermissaoNaoPergunta(t *testing.T) {
	e := newEnv()
	e.direct.allowed = true
	if err := e.write(t, e.session()); err != nil {
		t.Fatal(err)
	}
	if len(e.asked) != 0 || e.installed != 0 || e.helperStart != 0 || len(e.direct.sent) != 3 {
		t.Fatalf("perguntas=%v instalou=%d helper=%d enviados=%d", e.asked, e.installed, e.helperStart, len(e.direct.sent))
	}
}

// Nada é alterado no sistema sem o usuário escolher: a pergunta mostra o arquivo exato que será gravado.
func TestUSBSessionSemPermissaoPerguntaMostrandoARegra(t *testing.T) {
	e := newEnv()
	e.answer = choiceCancel
	_ = e.write(t, e.session())
	if len(e.asked) != 1 || !strings.Contains(e.asked[0], hardware.UdevRuleInfo().Path) || !strings.Contains(e.asked[0], `TAG+="uaccess"`) {
		t.Fatalf("a pergunta não mostra a regra: %q", e.asked)
	}
}

func TestUSBSessionCancelarNaoAlteraNada(t *testing.T) {
	e := newEnv()
	e.answer = choiceCancel
	err := e.write(t, e.session())
	if !errors.Is(err, hardware.ErrPermission) {
		t.Fatalf("queria ErrPermission, veio %v", err)
	}
	if e.installed != 0 || e.helperStart != 0 || len(e.direct.sent) != 0 {
		t.Fatalf("cancelar mexeu em algo: instalou=%d helper=%d", e.installed, e.helperStart)
	}
}

// Regra permanente: instala e, dali em diante, o app usa o acesso direto, sem helper elevado.
func TestUSBSessionRegraPermanenteDepoisUsaAcessoDireto(t *testing.T) {
	e := newEnv()
	e.answer = choicePermanent
	s := e.session()
	if err := e.write(t, s); err != nil {
		t.Fatal(err)
	}
	if e.installed != 1 || e.helperStart != 0 || len(e.direct.sent) != 3 {
		t.Fatalf("instalou=%d helper=%d diretos=%d", e.installed, e.helperStart, len(e.direct.sent))
	}
	if err := e.write(t, s); err != nil {
		t.Fatal(err)
	}
	if len(e.asked) != 1 || len(e.direct.sent) != 6 {
		t.Fatalf("voltou a perguntar/elevar: perguntas=%d diretos=%d", len(e.asked), len(e.direct.sent))
	}
}

// Elevação temporária: sobe o helper, nada é instalado, e a segunda gravação reaproveita o helper
// (uma senha por execução do app, não por gravação).
func TestUSBSessionElevarSoDestaVez(t *testing.T) {
	e := newEnv()
	e.answer = choiceTemporary
	s := e.session()
	if err := e.write(t, s); err != nil {
		t.Fatal(err)
	}
	if err := e.write(t, s); err != nil {
		t.Fatal(err)
	}
	if e.installed != 0 || e.helperStart != 1 || len(e.helper.sent) != 6 || len(e.asked) != 1 {
		t.Fatalf("instalou=%d helpers=%d enviadosHelper=%d perguntas=%d", e.installed, e.helperStart, len(e.helper.sent), len(e.asked))
	}
	if len(e.direct.sent) != 0 {
		t.Fatal("com o helper ativo, nada deveria sair pelo acesso direto")
	}
}

func TestUSBSessionSenhaCanceladaNoPolkitVolta0Erro(t *testing.T) {
	e := newEnv()
	e.answer = choicePermanent
	e.installErr = hardware.ErrElevationDenied
	err := e.write(t, e.session())
	if !errors.Is(err, hardware.ErrElevationDenied) {
		t.Fatalf("queria ErrElevationDenied, veio %v", err)
	}
	e2 := newEnv()
	e2.answer = choiceTemporary
	e2.helperErr = hardware.ErrElevationDenied
	if err := e2.write(t, e2.session()); !errors.Is(err, hardware.ErrElevationDenied) {
		t.Fatalf("helper: queria ErrElevationDenied, veio %v", err)
	}
}

// Instalou, mas o sistema ainda não liberou (udev é assíncrono além do prazo): erro claro, sem loop eterno.
func TestUSBSessionRegraInstaladaMasAindaSemAcesso(t *testing.T) {
	e := newEnv()
	e.answer = choicePermanent
	s := newUSBSession(usbDeps{
		newDirect:   func() hardware.Transport { return &gate{} }, // nunca libera
		ask:         func(permissionPrompt) (string, error) { return choicePermanent, nil },
		installRule: func() error { e.installed++; return nil },
		startHelper: func() (helperTransport, error) { return e.helper, nil },
		wait:        func(time.Duration) {},
		now:         time.Now,
	})
	err := e.write(t, s)
	if !errors.Is(err, hardware.ErrPermission) || e.installed != 1 {
		t.Fatalf("err=%v instalou=%d", err, e.installed)
	}
}

// Sem teclado plugado não adianta pedir permissão: nenhuma pergunta, erro direto.
func TestUSBSessionSemTecladoNaoPergunta(t *testing.T) {
	e := newEnv()
	e.direct.absent = true
	err := e.write(t, e.session())
	if !errors.Is(err, hardware.ErrNoDevice) || len(e.asked) != 0 {
		t.Fatalf("err=%v perguntas=%d", err, len(e.asked))
	}
}

// Fechar a sessão encerra o helper elevado (não pode sobrar processo root ao fechar o app).
func TestUSBSessionCloseEncerraOHelper(t *testing.T) {
	e := newEnv()
	e.answer = choiceTemporary
	s := e.session()
	if err := e.write(t, s); err != nil {
		t.Fatal(err)
	}
	if err := s.Close(); err != nil || !e.helper.closed {
		t.Fatalf("err=%v helperFechado=%v", err, e.helper.closed)
	}
}

// Aplicar manda ao teclado o MESMO que gravou nos .hex (a cópia que o usuário pode conferir).
func TestApplyEnviaAoTecladoOsPacotesDosHex(t *testing.T) {
	e := newEnv()
	e.direct.allowed = true
	a := newAppWithRoot(t.TempDir())
	a.usb = e.session()
	dir, err := a.Apply(a.InitialState(), 0)
	if err != nil {
		t.Fatal(err)
	}
	if len(e.direct.sent) != 3 {
		t.Fatalf("enviou %d pacotes, queria 3", len(e.direct.sent))
	}
	for i, name := range []string{"KEY_MAP.hex", "RGB_COLOR.hex", "RGB_EFFECT.hex"} {
		if got, want := e.direct.sent[i].Data, readFile(t, dir+"/"+name); string(got) != string(want) {
			t.Errorf("%s: o que foi ao teclado difere do .hex gerado", name)
		}
	}
}

// Se o teclado não recebeu, o estado NÃO vira "aplicado" (a UI continua com pendências),
// mas os .hex ficam e o erro diz onde.
func TestApplyFalhaDeUSBNaoMarcaComoAplicado(t *testing.T) {
	e := newEnv()
	e.direct.absent = true
	a := newAppWithRoot(t.TempDir())
	a.usb = e.session()
	s := a.InitialState()
	s.Size = "100%"
	dir, err := a.Apply(s, 0)
	if !errors.Is(err, hardware.ErrNoDevice) {
		t.Fatalf("queria ErrNoDevice, veio %v", err)
	}
	if a.Applied().Size == "100%" {
		t.Error("o estado virou aplicado sem o teclado ter recebido")
	}
	if dir == "" || !strings.Contains(err.Error(), dir) {
		t.Errorf("o erro deveria dizer onde ficaram os .hex (%q): %v", dir, err)
	}
}

// Remover a regra exige confirmação, e o aviso de que o acesso só cai ao reconectar/reiniciar é obrigatório:
// sem ele o usuário acharia que a remoção falhou porque o app continua abrindo o teclado.
func TestRemoveRuleAvisaQueSoVaiValerDepoisDeReconectar(t *testing.T) {
	e := newEnv()
	removed := 0
	d := e.depsFor()
	d.removeRule = func() error { removed++; return nil }
	var shown permissionPrompt
	d.ask = func(p permissionPrompt) (string, error) { shown = p; return choiceRemove, nil }
	if err := newUSBSession(d).RemoveRule(); err != nil {
		t.Fatal(err)
	}
	m := strings.ToLower(shown.Message)
	if removed != 1 || !strings.Contains(m, "desconectado") || !strings.Contains(m, "reconectado") || !strings.Contains(m, "reiniciado") {
		t.Fatalf("removidas=%d aviso=%q", removed, shown.Message)
	}
	if shown.Buttons[len(shown.Buttons)-1] != choiceCancel {
		t.Fatalf("o último botão tem de ser Cancelar: %v", shown.Buttons)
	}
}

func TestRemoveRuleCancelarNaoRemove(t *testing.T) {
	e := newEnv()
	removed := 0
	d := e.depsFor()
	d.removeRule = func() error { removed++; return nil }
	d.ask = func(permissionPrompt) (string, error) { return choiceCancel, nil }
	if err := newUSBSession(d).RemoveRule(); err != nil || removed != 0 {
		t.Fatalf("err=%v removidas=%d", err, removed)
	}
}

func TestRemoveRuleSenhaCanceladaVoltaOErro(t *testing.T) {
	e := newEnv()
	d := e.depsFor()
	d.removeRule = func() error { return hardware.ErrElevationDenied }
	d.ask = func(permissionPrompt) (string, error) { return choiceRemove, nil }
	if err := newUSBSession(d).RemoveRule(); !errors.Is(err, hardware.ErrElevationDenied) {
		t.Fatalf("veio %v", err)
	}
}

// O botão da UI só aparece se existe regra para remover.
func TestRuleInstalledVemDaVerificacaoDoSistema(t *testing.T) {
	e := newEnv()
	d := e.depsFor()
	d.ruleInstalled = func() bool { return true }
	if !newUSBSession(d).RuleInstalled() {
		t.Fatal("regra instalada não foi reportada")
	}
	d.ruleInstalled = func() bool { return false }
	if newUSBSession(d).RuleInstalled() {
		t.Fatal("sem regra não pode reportar instalada")
	}
}

// relGate é o USB direto que conta quantas vezes o app devolveu o teclado.
type relGate struct {
	gate
	released int
}

func (g *relGate) Release() { g.released++ }

// Intenção (bug visto no teclado em 2026-12-06): depois de um Aplicar o app ficava segurando a interface 1 e o serviço de live
// falhava com LIBUSB_ERROR_BUSY. O Release do transporte real tem de chegar até ele, atravessando o embrulho da sessão.
func TestUSBSessionDevolveOTecladoDepoisDeGravar(t *testing.T) {
	e := newEnv()
	g := &relGate{gate: gate{allowed: true}}
	d := e.depsFor()
	d.newDirect = func() hardware.Transport { return g }
	s := newUSBSession(d)
	pk := testPack(t)
	if err := s.WriteProfile(pk.KeyMap, pk.Color, pk.Effect); err != nil {
		t.Fatal(err)
	}
	if g.released != 1 {
		t.Fatalf("o teclado devia ser devolvido uma vez depois de gravar, foi %d", g.released)
	}
}
