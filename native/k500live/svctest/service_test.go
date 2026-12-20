// Testes do serviço de live (k500live) rodando o binário real em --dry-run: em vez de USB ele grava cada pacote enviado
// em um arquivo, o que permite checar ordem, ritmo e economia de envio sem teclado. O teste com teclado é manual.
package svctest_test

import (
	"bytes"
	"fmt"
	"net"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/IagoMonte/K500GUI/internal/pack"
)

var binary string

func TestMain(m *testing.M) {
	dir, err := os.MkdirTemp("", "k500live")
	if err != nil {
		panic(err)
	}
	binary = filepath.Join(dir, "k500live")
	cmd := exec.Command("make", "-s", "-C", "..", "OUT="+binary)
	cmd.Stdout, cmd.Stderr = os.Stdout, os.Stderr
	if err := cmd.Run(); err != nil {
		fmt.Fprintln(os.Stderr, "FALHA ao compilar o k500live (precisa de gcc, make e build/libusb: scripts/build-libusb.sh):", err)
		os.Exit(1)
	}
	code := m.Run()
	os.RemoveAll(dir)
	os.Exit(code)
}

type svc struct {
	t    *testing.T
	sock string
	out  string
	cmd  *exec.Cmd
}

// start sobe o serviço SEM barramento de sessão (endereço que não existe): o serviço tem de funcionar sem ícone, e os testes
// não enchem a barra do usuário de ícones. Os testes da bandeja usam startOn com um barramento privado.
func start(t *testing.T) *svc { return startOn(t, "unix:path=/nonexistent/sem-barramento") }

func startOn(t *testing.T, busAddr string, extra ...string) *svc {
	t.Helper()
	dir := t.TempDir()
	s := &svc{t: t, sock: filepath.Join(dir, "s.sock"), out: filepath.Join(dir, "out.bin")}
	s.cmd = exec.Command(binary, append([]string{"--socket", s.sock, "--dry-run", s.out}, extra...)...)
	s.cmd.Env = append(os.Environ(), "DBUS_SESSION_BUS_ADDRESS="+busAddr)
	s.cmd.Stderr = os.Stderr
	if err := s.cmd.Start(); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { s.cmd.Process.Kill(); s.cmd.Wait() })
	for i := 0; i < 100; i++ {
		if _, err := os.Stat(s.sock); err == nil {
			return s
		}
		time.Sleep(10 * time.Millisecond)
	}
	t.Fatal("o serviço não abriu o socket")
	return nil
}

// do manda um comando e devolve a resposta (uma linha).
func (s *svc) do(cmd string) string {
	s.t.Helper()
	c, err := net.DialTimeout("unix", s.sock, time.Second)
	if err != nil {
		s.t.Fatal(err)
	}
	defer c.Close()
	c.SetDeadline(time.Now().Add(2 * time.Second))
	fmt.Fprintf(c, "%s\n", cmd)
	buf := make([]byte, 512)
	n, err := c.Read(buf)
	if err != nil {
		s.t.Fatalf("%q: sem resposta: %v", cmd, err)
	}
	return strings.TrimSpace(string(buf[:n]))
}

func (s *svc) mustOK(cmd string) string {
	s.t.Helper()
	r := s.do(cmd)
	if !strings.HasPrefix(r, "ok") {
		s.t.Fatalf("%q -> %q", cmd, r)
	}
	return r
}

// load grava os quadros em .k5frames e manda o serviço carregar.
func (s *svc) load(fps int, frames []pack.LiveFrame) {
	s.t.Helper()
	data, err := pack.EncodeLiveFrames("60%", fps, frames)
	if err != nil {
		s.t.Fatal(err)
	}
	p := filepath.Join(filepath.Dir(s.sock), "a.k5frames")
	if err := os.WriteFile(p, data, 0o600); err != nil {
		s.t.Fatal(err)
	}
	s.mustOK("load " + p)
}

// sent lê os pacotes gravados até agora.
func (s *svc) sent() [][]byte {
	s.t.Helper()
	b, err := os.ReadFile(s.out)
	if err != nil || len(b)%pack.LivePacketSize != 0 {
		s.t.Fatalf("saída do dry-run inválida: %v (%d bytes)", err, len(b))
	}
	var out [][]byte
	for i := 0; i < len(b); i += pack.LivePacketSize {
		out = append(out, b[i:i+pack.LivePacketSize])
	}
	return out
}

func colors(n int) []pack.LiveFrame {
	f := make([]pack.LiveFrame, n)
	for i := range f {
		f[i] = pack.LiveFrame{"W": {R: byte(10 + i*20)}}
	}
	return f
}

func index(t *testing.T, p []byte, want [][]byte) int {
	t.Helper()
	for i, w := range want {
		if bytes.Equal(p, w) {
			return i
		}
	}
	t.Fatal("o serviço enviou um pacote que não está no arquivo")
	return -1
}

func packets(t *testing.T, fr []pack.LiveFrame) [][]byte {
	var out [][]byte
	for _, f := range fr {
		p, err := pack.LivePacket("60%", f)
		if err != nil {
			t.Fatal(err)
		}
		out = append(out, p)
	}
	return out
}

// Intenção: o teclado tem de mostrar a animação na ordem do arquivo, em loop, sem pular nem repetir quadro. O pacote que sai
// é byte a byte o que o app gerou (nenhuma tradução no serviço).
func TestToca_OsPacotesDoArquivoNaOrdemEmLoop(t *testing.T) {
	fr := colors(4)
	want := packets(t, fr)
	s := start(t)
	s.load(20, fr)
	s.mustOK("play")
	time.Sleep(1300 * time.Millisecond)
	s.mustOK("stop")
	got := s.sent()
	if len(got) < 24 || len(got) > 27 {
		t.Fatalf("a 20 fps em 1,3 s esperava ~26 quadros, saíram %d", len(got))
	}
	first := index(t, got[0], want)
	if first != 0 {
		t.Errorf("devia começar no quadro 0, começou no %d", first)
	}
	for i := 1; i < len(got); i++ {
		if a, b := index(t, got[i-1], want), index(t, got[i], want); b != (a+1)%4 {
			t.Fatalf("quadro %d: veio %d depois de %d", i, b, a)
		}
	}
}

// Intenção: o relógio é absoluto. Dormir um tempo fixo entre envios acumula atraso (o loop de 2 s ficaria cada vez mais
// lento); aqui 60 quadros a 30 fps têm de caber em ~2 s.
func TestToca_RitmoNaoDerivaComOTempo(t *testing.T) {
	s := start(t)
	s.load(30, colors(6))
	s.mustOK("play")
	time.Sleep(2000 * time.Millisecond)
	s.mustOK("stop")
	if n := len(s.sent()); n < 58 || n > 62 {
		t.Fatalf("a 30 fps em 2 s esperava ~60 quadros, saíram %d", n)
	}
}

// Intenção: o firmware zera o live em ~4,1 s sem quadro, então o serviço reenvia o quadro parado, mas só ~1 vez por segundo:
// repetir 30 vezes por segundo o mesmo pacote gasta USB e CPU à toa.
func TestToca_QuadroParadoSoSeReenviaParaManterVivo(t *testing.T) {
	s := start(t)
	s.load(10, []pack.LiveFrame{{"W": {R: 200}}, {"W": {R: 200}}})
	s.mustOK("play")
	time.Sleep(2500 * time.Millisecond)
	s.mustOK("stop")
	if n := len(s.sent()); n < 2 || n > 4 {
		t.Fatalf("quadro parado por 2,5 s: esperava 3 envios (0 s, 1 s, 2 s), saíram %d", n)
	}
}

// Intenção: parar tem de parar de verdade (e é o que o Aplicar usa para liberar o teclado).
func TestStop_NaoEnviaMaisNada(t *testing.T) {
	s := start(t)
	s.load(30, colors(3))
	s.mustOK("play")
	time.Sleep(300 * time.Millisecond)
	s.mustOK("stop")
	n := len(s.sent())
	time.Sleep(400 * time.Millisecond)
	if m := len(s.sent()); m != n {
		t.Fatalf("enviou %d pacotes depois do stop", m-n)
	}
	if st := s.mustOK("status"); !strings.Contains(st, "state=stopped") {
		t.Errorf("status: %s", st)
	}
}

// Intenção: erro alto. Arquivo estragado ou comando sem sentido não pode tocar lixo no teclado nem derrubar o serviço, e o
// que já estava carregado continua valendo.
func TestRecusaEntradaInvalidaSemPerderOEstado(t *testing.T) {
	s := start(t)
	if r := s.do("play"); !strings.HasPrefix(r, "err") {
		t.Errorf("play sem nada carregado devia dar erro: %q", r)
	}
	s.load(10, colors(2))
	bad := filepath.Join(filepath.Dir(s.sock), "ruim.k5frames")
	good, _ := os.ReadFile(filepath.Join(filepath.Dir(s.sock), "a.k5frames"))
	os.WriteFile(bad, good[:len(good)-1], 0o600)
	if r := s.do("load " + bad); !strings.HasPrefix(r, "err") {
		t.Errorf("arquivo truncado devia ser recusado: %q", r)
	}
	// Cada defeito de cabeçalho/conteúdo é recusado pelo serviço, não só por quem gerou o arquivo.
	corrupt := map[string]func(b []byte){
		"magic":         func(b []byte) { b[0] = 'X' },
		"versão futura": func(b []byte) { b[4] = 99 },
		"fps zero":      func(b []byte) { b[6], b[7] = 0, 0 },
		"quadros zero":  func(b []byte) { b[8], b[9], b[10], b[11] = 0, 0, 0, 0 },
		"sem ID 8":      func(b []byte) { b[12+382] = 7 }, // o 2º quadro não começa com o ID do report
	}
	for name, mutate := range corrupt {
		b := append([]byte{}, good...)
		mutate(b)
		os.WriteFile(bad, b, 0o600)
		if r := s.do("load " + bad); !strings.HasPrefix(r, "err") {
			t.Errorf("%s devia ser recusado: %q", name, r)
		}
	}
	if r := s.do("load /nao/existe.k5frames"); !strings.HasPrefix(r, "err") {
		t.Errorf("arquivo inexistente devia dar erro: %q", r)
	}
	if r := s.do("dançar"); !strings.HasPrefix(r, "err") {
		t.Errorf("comando desconhecido devia dar erro: %q", r)
	}
	if st := s.mustOK("status"); !strings.Contains(st, "frames=2") || !strings.Contains(st, "fps=10") {
		t.Errorf("o arquivo bom devia continuar carregado: %s", st)
	}
}

// Intenção: carregar uma animação nova enquanto toca troca a animação sem o usuário apertar play de novo.
func TestLoadTocandoTrocaAAnimacao(t *testing.T) {
	s := start(t)
	a, b := colors(2), []pack.LiveFrame{{"A": {B: 90}}, {"A": {B: 190}}}
	s.load(20, a)
	s.mustOK("play")
	time.Sleep(200 * time.Millisecond)
	s.load(20, b)
	time.Sleep(300 * time.Millisecond)
	s.mustOK("stop")
	got, wantB := s.sent(), packets(t, b)
	if !bytes.Equal(got[len(got)-1], wantB[0]) && !bytes.Equal(got[len(got)-1], wantB[1]) {
		t.Error("depois do load o serviço devia estar tocando a animação nova")
	}
}

// Intenção: o app abre o serviço junto com a GUI; abrir uma segunda cópia não pode brigar pelo teclado nem roubar o socket.
func TestSegundaInstanciaRecusa(t *testing.T) {
	s := start(t)
	out, err := exec.Command(binary, "--socket", s.sock, "--dry-run", s.out+"2").CombinedOutput()
	if err == nil || !strings.Contains(string(out), "já está rodando") {
		t.Fatalf("segunda instância devia sair com erro: %v %s", err, out)
	}
	s.mustOK("status") // a primeira continua de pé
}

// Intenção: o serviço só fecha quando mandam; e ao fechar não deixa o socket para trás.
func TestQuitFechaELimpaOSocket(t *testing.T) {
	s := start(t)
	s.mustOK("quit")
	done := make(chan error, 1)
	go func() { done <- s.cmd.Wait() }()
	select {
	case err := <-done:
		if err != nil {
			t.Errorf("devia sair com sucesso: %v", err)
		}
	case <-time.After(2 * time.Second):
		t.Fatal("não saiu depois do quit")
	}
	if _, err := os.Stat(s.sock); err == nil {
		t.Error("o socket ficou no disco")
	}
}

// Intenção: um socket de uma execução anterior que morreu não pode impedir o serviço de subir.
func TestSocketVelhoNaoImpede(t *testing.T) {
	dir := t.TempDir()
	sock := filepath.Join(dir, "s.sock")
	l, err := net.Listen("unix", sock)
	if err != nil {
		t.Fatal(err)
	}
	l.(*net.UnixListener).SetUnlinkOnClose(false)
	l.Close() // deixa o arquivo, sem ninguém ouvindo
	cmd := exec.Command(binary, "--socket", sock, "--dry-run", filepath.Join(dir, "o"))
	if err := cmd.Start(); err != nil {
		t.Fatal(err)
	}
	defer func() { cmd.Process.Kill(); cmd.Wait() }()
	for i := 0; i < 100; i++ {
		if c, err := net.Dial("unix", sock); err == nil {
			c.Close()
			return
		}
		time.Sleep(10 * time.Millisecond)
	}
	t.Fatal("o serviço não subiu com um socket velho no caminho")
}
