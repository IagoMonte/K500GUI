package hardware

import (
	"errors"
	"io"
	"strings"
	"testing"

	"github.com/IagoMonte/K500GUI/internal/flashmap"
)

// pair liga um HelperClient a um RunHelper por pipes, como o pkexec faria por stdin/stdout.
func pair(t *testing.T, tr Transport) (*HelperClient, chan error) {
	t.Helper()
	cr, hw := io.Pipe() // helper -> cliente
	hr, cw := io.Pipe() // cliente -> helper
	done := make(chan error, 1)
	go func() {
		err := RunHelper(hr, hw, tr)
		hw.Close()
		done <- err
	}()
	c := NewHelperClient(cr, cw)
	t.Cleanup(func() { c.Close() })
	return c, done
}

func TestHelperRepassaUmQuadroValido(t *testing.T) {
	ft := &fakeTransport{}
	c, _ := pair(t, ft)
	if err := c.Control(liveTransfer()); err != nil {
		t.Fatal(err)
	}
	if len(ft.sent) != 1 || ft.sent[0].WValue != 0x0308 || len(ft.sent[0].Data) != 382 {
		t.Fatalf("o helper alterou ou perdeu o transfer: %+v", ft.sent)
	}
}

// O processo elevado não confia no app (que roda sem privilégio): reaplica o guard sozinho.
// Um wValue fora da lista (ex.: ID de firmware) nunca pode chegar ao USB como root.
func TestHelperRecusaTransferQueOGuardNegaSemTocarNoUSB(t *testing.T) {
	ft := &fakeTransport{}
	c, _ := pair(t, ft)
	bad := liveTransfer()
	bad.WValue = 0x0307
	if err := c.Control(bad); err == nil {
		t.Fatal("transfer proibido passou pelo helper")
	}
	short := liveTransfer()
	short.Data = short.Data[:10]
	if err := c.Control(short); err == nil {
		t.Fatal("quadro curto passou pelo helper")
	}
	if len(ft.sent) != 0 {
		t.Fatalf("o USB foi tocado por transfer proibido: %d envios", len(ft.sent))
	}
}

// A UI decide o fluxo pelo tipo do erro: ele precisa atravessar o pipe.
func TestHelperPreservaOsTiposDeErro(t *testing.T) {
	for _, want := range []error{ErrPermission, ErrNoDevice} {
		ft := &errTransport{err: want}
		c, _ := pair(t, ft)
		if err := c.Control(liveTransfer()); !errors.Is(err, want) {
			t.Errorf("queria %v, veio %v", want, err)
		}
	}
	c, _ := pair(t, &errTransport{err: errors.New("usb: timeout")})
	err := c.Control(liveTransfer())
	if err == nil || errors.Is(err, ErrPermission) || errors.Is(err, ErrNoDevice) || !strings.Contains(err.Error(), "timeout") {
		t.Fatalf("erro genérico deformado: %v", err)
	}
}

type errTransport struct{ err error }

func (e *errTransport) Control(flashmap.Transfer) error { return e.err }

// Se o helper morre (usuário cancelou o polkit, crash), o envio falha em vez de travar.
func TestHelperClientErroQuandoOHelperMorre(t *testing.T) {
	cr, hw := io.Pipe()
	hr, cw := io.Pipe()
	c := NewHelperClient(cr, cw)
	hw.Close()
	hr.Close()
	if err := c.Control(liveTransfer()); err == nil {
		t.Fatal("deveria falhar com o helper morto")
	}
}

// Entrada malformada responde erro e segue viva: não derruba a sessão elevada nem executa nada.
func TestHelperIgnoraLixoSemTocarNoUSB(t *testing.T) {
	ft := &fakeTransport{}
	in := strings.NewReader("isto não é json\n{\"bm\":33}\n")
	var out strings.Builder
	if err := RunHelper(in, &out, ft); err != nil {
		t.Fatal(err)
	}
	if len(ft.sent) != 0 {
		t.Fatalf("lixo chegou ao USB: %+v", ft.sent)
	}
	if strings.Count(out.String(), "\n") != 2 {
		t.Fatalf("uma resposta por linha, veio %q", out.String())
	}
}

// pkexec exige caminho absoluto e o binário precisa entrar no modo helper por argumento fixo.
func TestElevatedCommandUsaCaminhoAbsolutoEArgumentoFixo(t *testing.T) {
	got := elevatedArgs("/opt/k500gui/k500gui", flagUSBHelper)
	want := []string{"/opt/k500gui/k500gui", "--usb-helper"}
	if len(got) != 2 || got[0] != want[0] || got[1] != want[1] {
		t.Fatalf("%v", got)
	}
	if args := elevatedArgs("relativo/k500", flagUSBHelper); args != nil {
		t.Fatalf("caminho relativo deveria ser recusado: %v", args)
	}
}
