package hardware

import (
	"errors"
	"io"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

// fakePkexec troca o PATH por uma pasta só com um pkexec falso: nenhum teste daqui eleva nada de verdade.
// O script recebe o mesmo que o pkexec receberia (caminho do binário e a flag) e anota em args.
func fakePkexec(t *testing.T, body string) (args func() string) {
	t.Helper()
	dir := t.TempDir()
	log := filepath.Join(dir, "args")
	script := "#!/bin/sh\necho \"$@\" > '" + log + "'\n" + body + "\n"
	if err := os.WriteFile(filepath.Join(dir, "pkexec"), []byte(script), 0o755); err != nil {
		t.Fatal(err)
	}
	t.Setenv("PATH", dir)
	return func() string { b, _ := os.ReadFile(log); return strings.TrimSpace(string(b)) }
}

// Cancelar a senha tem de virar um erro próprio (a UI diz "negada"), e não um "exit status 126".
func TestRegraUdevElevaEsteBinarioEReconheceSenhaNegada(t *testing.T) {
	self, _ := os.Executable()
	for _, c := range []struct {
		name string
		call func() error
		flag string
	}{{"instalar", InstallUdevRule, flagInstallUdev}, {"remover", RemoveUdevRule, flagRemoveUdev}} {
		args := fakePkexec(t, "exit 0")
		if err := c.call(); err != nil {
			t.Fatalf("%s: %v", c.name, err)
		}
		if got := args(); got != self+" "+c.flag {
			t.Fatalf("%s: pkexec recebeu %q", c.name, got)
		}
		for _, code := range []string{"126", "127"} {
			fakePkexec(t, "exit "+code)
			if err := c.call(); !errors.Is(err, ErrElevationDenied) {
				t.Fatalf("%s com exit %s: %v", c.name, code, err)
			}
		}
		fakePkexec(t, "exit 1") // falha do próprio instalador não é "senha negada"
		if err := c.call(); err == nil || errors.Is(err, ErrElevationDenied) {
			t.Fatalf("%s com exit 1: %v", c.name, err)
		}
	}
}

func TestHelperElevadoFalaPeloStdinEStdoutDoPkexec(t *testing.T) {
	args := fakePkexec(t, `while read -r line; do echo '{"ok":true}'; done`)
	h, err := StartElevatedHelper()
	if err != nil {
		t.Fatal(err)
	}
	if err := h.Control(liveTransfer()); err != nil {
		t.Fatal(err)
	}
	if err := h.Close(); err != nil {
		t.Fatal(err)
	}
	if !strings.HasSuffix(args(), " "+flagUSBHelper) {
		t.Fatalf("pkexec recebeu %q", args())
	}
}

func TestHelperElevadoSemPkexecFalhaAlto(t *testing.T) {
	t.Setenv("PATH", t.TempDir())
	if _, err := StartElevatedHelper(); err == nil || !strings.Contains(err.Error(), "pkexec") {
		t.Fatalf("erro: %v", err)
	}
}

// O modo helper sai sozinho quando o app fecha o stdin, sem nunca ter aberto o teclado (a abertura é no 1º envio).
func TestModoHelperEncerraNoFimDoStdin(t *testing.T) {
	r, w, err := os.Pipe()
	if err != nil {
		t.Fatal(err)
	}
	old := os.Stdin
	os.Stdin = r
	defer func() { os.Stdin = old }()
	w.Close()
	done := make(chan error, 1)
	go func() {
		handled, err := RunElevatedMode([]string{"k500gui", flagUSBHelper})
		if !handled {
			err = errors.New("a flag do helper não foi tratada")
		}
		done <- err
	}()
	select {
	case err := <-done:
		if err != nil && !errors.Is(err, io.EOF) {
			t.Fatal(err)
		}
	case <-time.After(5 * time.Second):
		t.Fatal("o helper não encerrou")
	}
}

// Abrir o app normalmente (ou com argumento que não é nosso) não pode cair em modo elevado.
func TestSemFlagDeElevacaoSegueParaAJanela(t *testing.T) {
	for _, args := range [][]string{{"k500gui"}, {"k500gui", "--outra"}, nil} {
		if handled, err := RunElevatedMode(args); handled || err != nil {
			t.Fatalf("%v: %v %v", args, handled, err)
		}
	}
}

// O erro de um comando do sistema leva o que ele imprimiu: sem isso o usuário só vê "exit status 1".
func TestComandoDoSistemaDevolveASaidaNoErro(t *testing.T) {
	if err := realRun("/bin/sh", "-c", "exit 0"); err != nil {
		t.Fatal(err)
	}
	err := realRun("/bin/sh", "-c", "echo motivo-da-falha; exit 3")
	if err == nil || !strings.Contains(err.Error(), "motivo-da-falha") {
		t.Fatalf("erro: %v", err)
	}
}

func TestRegraUdevPropagaFalhas(t *testing.T) {
	boom := errors.New("udevadm quebrou")
	run := func(string, ...string) error { return boom }
	if err := installUdevRule(t.TempDir(), run); !errors.Is(err, boom) {
		t.Fatalf("reload falho: %v", err)
	}
	// sem pasta de regras não há o que recarregar
	called := false
	err := installUdevRule(filepath.Join(t.TempDir(), "nao-existe"), func(string, ...string) error { called = true; return nil })
	if err == nil || called {
		t.Fatalf("erro=%v, udevadm chamado=%v", err, called)
	}
	// remover o que não dá para remover (pasta não vazia no lugar do arquivo) falha antes do reload
	dir := t.TempDir()
	os.MkdirAll(filepath.Join(dir, UdevRuleName, "x"), 0o755)
	if err := removeUdevRule(dir, run); err == nil || errors.Is(err, boom) {
		t.Fatalf("remoção falha: %v", err)
	}
}

// O relógio real precisa valer o mesmo intervalo mínimo de flash que os testes usam com relógio falso.
func TestLinkComRelogioRealRecusaDuasGravacoesSeguidas(t *testing.T) {
	km, co, ef := fullProfile(t)
	l := NewLink(&fakeTransport{})
	if err := l.WriteProfile(km, co, ef); err != nil {
		t.Fatal(err)
	}
	if err := l.WriteProfile(km, co, ef); !errors.Is(err, ErrTooSoon) {
		t.Fatalf("erro: %v", err)
	}
}

// A UI mostra quantos pacotes entraram e o errors.Is continua enxergando a causa.
func TestErroParcialContaOsPacotesEPreservaACausa(t *testing.T) {
	err := error(&PartialWriteError{Written: 1, Total: 3, Err: ErrNoDevice})
	if !errors.Is(err, ErrNoDevice) || !strings.Contains(err.Error(), "1 de 3") {
		t.Fatalf("erro: %v", err)
	}
}
