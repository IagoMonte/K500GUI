package livesvc

import (
	"bufio"
	"errors"
	"fmt"
	"net"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"sync"
	"syscall"
	"testing"
	"time"
)

// O TestMain também faz o papel do "k500live" falso: o Ensure inicia o binário, e aqui o binário é este próprio teste
// reexecutado com LIVESVC_HELPER=1. Ele escuta no socket que recebe em --socket, responde "ok" e grava os argumentos.
func TestMain(m *testing.M) {
	if os.Getenv("LIVESVC_HELPER") == "1" {
		helper()
		return
	}
	os.Exit(m.Run())
}

func helper() {
	var sock string
	for i, a := range os.Args {
		if a == "--socket" {
			sock = os.Args[i+1]
		}
	}
	if out := os.Getenv("LIVESVC_ARGS_OUT"); out != "" {
		f, _ := os.OpenFile(out, os.O_APPEND|os.O_CREATE|os.O_WRONLY, 0o600)
		fmt.Fprintln(f, strings.Join(os.Args[1:], " "), "sid="+strconv.Itoa(sid()))
		f.Close()
	}
	l, err := net.Listen("unix", sock)
	if err != nil {
		os.Exit(3)
	}
	for {
		c, err := l.Accept()
		if err != nil {
			return
		}
		line, _ := bufio.NewReader(c).ReadString('\n')
		fmt.Fprint(c, "ok\n")
		c.Close()
		if strings.TrimSpace(line) == "quit" {
			return
		}
	}
}

func sid() int { id, _, _ := syscall.Syscall(syscall.SYS_GETSID, 0, 0, 0); return int(id) }

// fake é um serviço de mentira: anota cada linha recebida e responde com o que o teste mandar.
type fake struct {
	mu    sync.Mutex
	lines []string
	reply func(line string) string
}

func serve(t *testing.T, reply func(string) string) (*Service, *fake) {
	t.Helper()
	sock := filepath.Join(t.TempDir(), "s.sock")
	l, err := net.Listen("unix", sock)
	if err != nil {
		t.Fatal(err)
	}
	f := &fake{reply: reply}
	go func() {
		for {
			c, err := l.Accept()
			if err != nil {
				return
			}
			line, _ := bufio.NewReader(c).ReadString('\n')
			line = strings.TrimSpace(line)
			f.mu.Lock()
			f.lines = append(f.lines, line)
			f.mu.Unlock()
			fmt.Fprint(c, f.reply(line)+"\n")
			c.Close()
		}
	}()
	t.Cleanup(func() { l.Close() })
	return &Service{Socket: sock}, f
}

func (f *fake) got() []string {
	f.mu.Lock()
	defer f.mu.Unlock()
	return append([]string{}, f.lines...)
}

// Intenção: enviar = carregar o arquivo e depois tocar, nessa ordem (tocar antes de carregar tocaria a animação velha).
func TestSendCarregaEDepoisToca(t *testing.T) {
	s, f := serve(t, func(string) string { return "ok" })
	if err := s.Send("/tmp/a b.k5frames"); err != nil {
		t.Fatal(err)
	}
	if got := strings.Join(f.got(), "|"); got != "load /tmp/a b.k5frames|play" {
		t.Fatalf("comandos: %s", got)
	}
}

// Intenção: erro alto. Se o serviço recusa (arquivo estragado, USB sem permissão), o app mostra o motivo exato e NÃO manda tocar.
func TestSendRecusadoDevolveOMotivoESoPara(t *testing.T) {
	s, f := serve(t, func(l string) string {
		if strings.HasPrefix(l, "load") {
			return "err não é um .k5frames"
		}
		return "ok"
	})
	err := s.Send("/x")
	var rej *Rejected
	if !errors.As(err, &rej) || rej.Msg != "não é um .k5frames" {
		t.Fatalf("esperava Rejected com o motivo: %v", err)
	}
	if len(f.got()) != 1 {
		t.Errorf("depois do load recusado não devia mandar mais nada: %v", f.got())
	}
}

// Intenção: o caso de uso real da falta de permissão: o load passa, o play falha ao abrir o USB. Send tem de devolver essa
// recusa (é ela que faz o app abrir o modal da regra udev) e não fingir que tocou.
func TestSendPlayRecusadoPorPermissao(t *testing.T) {
	s, _ := serve(t, func(l string) string {
		if l == "play" {
			return "err sem permissão para o teclado (regra udev)"
		}
		return "ok"
	})
	if err := s.Send("/x"); !IsPermission(err) {
		t.Fatalf("o play recusado por permissão devia voltar do Send: %v", err)
	}
}

// Intenção: o app decide abrir o modal da regra udev pela frase do serviço; sem teclado é outro problema e outra mensagem.
func TestIsPermission(t *testing.T) {
	if !IsPermission(&Rejected{Msg: "sem permissão para o teclado (regra udev)"}) {
		t.Error("devia reconhecer falta de permissão")
	}
	if IsPermission(&Rejected{Msg: "teclado 258a:0049 não encontrado"}) || IsPermission(errors.New("x")) || IsPermission(nil) {
		t.Error("só falta de permissão conta")
	}
}

// Intenção: o Aplicar chama Stop sempre; com o serviço desligado isso não pode ser erro (não há nada a liberar).
func TestStopSemServicoNaoEErro(t *testing.T) {
	s := &Service{Socket: filepath.Join(t.TempDir(), "nao-existe.sock")}
	if err := s.Stop(); err != nil {
		t.Fatalf("Stop sem serviço devia ser silencioso: %v", err)
	}
	if err := s.Send("/x"); !errors.Is(err, ErrNotRunning) {
		t.Errorf("Send sem Ensure devia dizer que o serviço não roda: %v", err)
	}
}

func TestStopManda(t *testing.T) {
	s, f := serve(t, func(string) string { return "ok" })
	if err := s.Stop(); err != nil || strings.Join(f.got(), "|") != "stop" {
		t.Fatalf("%v %v", err, f.got())
	}
}

// Intenção: a UI mostra o estado do serviço (inclusive o que foi mexido pela bandeja), então o status tem de ser lido inteiro,
// com a mensagem de erro que contém espaços.
func TestStatusLeTudo(t *testing.T) {
	s, _ := serve(t, func(string) string {
		return "ok state=error frames=120 fps=30 sent=44 error=sem permissão para o teclado (regra udev)"
	})
	st, err := s.Status()
	if err != nil {
		t.Fatal(err)
	}
	want := Status{Running: true, State: "error", Frames: 120, FPS: 30, Sent: 44, Error: "sem permissão para o teclado (regra udev)"}
	if st != want {
		t.Fatalf("%+v", st)
	}
	off := &Service{Socket: filepath.Join(t.TempDir(), "x")}
	if st, err := off.Status(); err != nil || st.Running {
		t.Errorf("serviço desligado: Running=false sem erro: %+v %v", st, err)
	}
}

func helperService(t *testing.T) (*Service, string) {
	t.Helper()
	exe, err := os.Executable()
	if err != nil {
		t.Fatal(err)
	}
	t.Setenv("LIVESVC_HELPER", "1")
	argsOut := filepath.Join(t.TempDir(), "args")
	t.Setenv("LIVESVC_ARGS_OUT", argsOut)
	return &Service{Socket: filepath.Join(t.TempDir(), "s.sock"), Binary: exe, AppCmd: "/opt/k500/K500GUI", Wait: 3 * time.Second}, argsOut
}

// Intenção: o app abre o serviço junto com a GUI e passa o comando que reabre o app (clique do meio na bandeja). Chamar de novo
// com ele já de pé não abre um segundo (o serviço é um só e dono do USB).
func TestEnsureIniciaUmaVezSo(t *testing.T) {
	s, argsOut := helperService(t)
	for i := 0; i < 3; i++ {
		if err := s.Ensure(); err != nil {
			t.Fatal(err)
		}
	}
	time.Sleep(300 * time.Millisecond) // um segundo processo indevido ainda estaria gravando a linha dele
	b, _ := os.ReadFile(argsOut)
	lines := strings.Split(strings.TrimSpace(string(b)), "\n")
	if len(lines) != 1 {
		t.Fatalf("o serviço foi iniciado %d vezes: %q", len(lines), lines)
	}
	if !strings.Contains(lines[0], "--socket "+s.Socket) || !strings.Contains(lines[0], "--app /opt/k500/K500GUI") {
		t.Errorf("argumentos: %s", lines[0])
	}
	if strings.Contains(lines[0], fmt.Sprintf("sid=%d", sid())) {
		t.Error("o serviço tem de ter a própria sessão (Setsid): fechar o app não pode matá-lo")
	}
	s.Do("quit")
}

// Intenção: erro alto. Sem o binário ou se ele nunca abre o socket, o usuário recebe uma frase que diz o que faltou.
func TestEnsureFalhaAlto(t *testing.T) {
	s := &Service{Socket: filepath.Join(t.TempDir(), "s.sock"), Binary: "/nao/existe/k500live", Wait: 200 * time.Millisecond}
	if err := s.Ensure(); err == nil || !strings.Contains(err.Error(), "k500live") {
		t.Errorf("devia dizer que não iniciou o k500live: %v", err)
	}
	t.Setenv("LIVESVC_HELPER", "")
	s.Binary = "/bin/true" // inicia, sai e nunca abre o socket
	if err := s.Ensure(); err == nil || !strings.Contains(err.Error(), "socket") {
		t.Errorf("devia dizer que o serviço não abriu o socket: %v", err)
	}
}

func TestFindBinary(t *testing.T) {
	dir := t.TempDir()
	if _, err := FindBinary(dir); err == nil {
		t.Error("sem o binário devia dar erro")
	}
	p := filepath.Join(dir, "k500live")
	os.WriteFile(p, []byte("#!/bin/sh\n"), 0o755)
	if got, err := FindBinary(dir); err != nil || got != p {
		t.Errorf("devia achar ao lado do app: %q %v", got, err)
	}
}

func TestDefaultSocketUsaORuntimeDir(t *testing.T) {
	t.Setenv("XDG_RUNTIME_DIR", "/run/user/1000")
	if got := DefaultSocket(); got != "/run/user/1000/k500live.sock" {
		t.Errorf("%s", got)
	}
}
