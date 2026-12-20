package svctest_test

import (
	"bufio"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/IagoMonte/K500GUI/internal/pack"
	"github.com/godbus/dbus/v5"
)

const (
	sniIface  = "org.kde.StatusNotifierItem"
	menuIface = "com.canonical.dbusmenu"
)

// fakeHost é o lado do Quickshell/waybar: o StatusNotifierWatcher, que só anota quem se registra.
type fakeHost struct{ registered chan string }

func (h *fakeHost) RegisterStatusNotifierItem(name string) *dbus.Error {
	h.registered <- name
	return nil
}

// privateBus sobe um dbus-daemon só deste teste e devolve o endereço.
func privateBus(t *testing.T) string {
	t.Helper()
	cmd := exec.Command("dbus-daemon", "--session", "--nofork", "--print-address=1")
	out, err := cmd.StdoutPipe()
	if err != nil {
		t.Fatal(err)
	}
	if err := cmd.Start(); err != nil {
		t.Fatalf("precisa do dbus-daemon: %v", err)
	}
	t.Cleanup(func() { cmd.Process.Kill(); cmd.Wait() })
	addr, err := bufio.NewReader(out).ReadString('\n')
	if err != nil {
		t.Fatal(err)
	}
	return strings.TrimSpace(addr)
}

func connect(t *testing.T, addr string) *dbus.Conn {
	t.Helper()
	c, err := dbus.Connect(addr)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { c.Close() })
	return c
}

func (h *fakeHost) serve(t *testing.T, c *dbus.Conn) {
	t.Helper()
	if err := c.Export(h, "/StatusNotifierWatcher", "org.kde.StatusNotifierWatcher"); err != nil {
		t.Fatal(err)
	}
	if r, err := c.RequestName("org.kde.StatusNotifierWatcher", dbus.NameFlagDoNotQueue); err != nil || r != dbus.RequestNameReplyPrimaryOwner {
		t.Fatalf("não virou o watcher: %v %v", r, err)
	}
}

type pixmap struct {
	W, H int32
	Px   []byte
}

// tray sobe o serviço num barramento privado, com o host falso já de pé, e devolve o item registrado.
type tray struct {
	*svc
	bus  *dbus.Conn
	item dbus.BusObject
	menu dbus.BusObject
}

func startTray(t *testing.T, extra ...string) *tray {
	t.Helper()
	addr := privateBus(t)
	conn := connect(t, addr)
	h := &fakeHost{registered: make(chan string, 4)}
	h.serve(t, conn)
	s := startOn(t, addr, extra...)
	select {
	case name := <-h.registered:
		return &tray{s, conn, conn.Object(name, "/StatusNotifierItem"), conn.Object(name, "/MenuBar")}
	case <-time.After(3 * time.Second):
		t.Fatal("o serviço não se registrou no host da bandeja")
	}
	return nil
}

func (tr *tray) centerPixel() (a, r, g, b byte) {
	tr.t.Helper()
	v, err := tr.item.GetProperty(sniIface + ".IconPixmap")
	if err != nil {
		tr.t.Fatal(err)
	}
	var pm []pixmap
	if err := v.Store(&pm); err != nil || len(pm) != 1 || pm[0].W != 22 || pm[0].H != 22 || len(pm[0].Px) != 22*22*4 {
		tr.t.Fatalf("IconPixmap inválido: %v %+v", err, pm)
	}
	i := (11*22 + 11) * 4
	return pm[0].Px[i], pm[0].Px[i+1], pm[0].Px[i+2], pm[0].Px[i+3]
}

func (tr *tray) tooltip() string {
	tr.t.Helper()
	v, err := tr.item.GetProperty(sniIface + ".ToolTip")
	if err != nil {
		tr.t.Fatal(err)
	}
	var tt struct {
		Icon  string
		Pix   []pixmap
		Title string
		Desc  string
	}
	if err := v.Store(&tt); err != nil {
		tr.t.Fatal(err)
	}
	return tt.Desc
}

type menuItem struct {
	ID       int32
	Props    map[string]dbus.Variant
	Children []dbus.Variant
}

func (tr *tray) labels() []string {
	tr.t.Helper()
	var rev uint32
	var root menuItem
	if err := tr.menu.Call(menuIface+".GetLayout", 0, int32(0), int32(-1), []string{}).Store(&rev, &root); err != nil {
		tr.t.Fatal(err)
	}
	var out []string
	for _, c := range root.Children {
		var it menuItem
		if err := c.Store(&it); err != nil {
			tr.t.Fatal(err)
		}
		out = append(out, it.Props["label"].Value().(string))
	}
	return out
}

func (tr *tray) click(id int32) {
	tr.t.Helper()
	if err := tr.menu.Call(menuIface+".Event", 0, id, "clicked", dbus.MakeVariant(""), uint32(0)).Err; err != nil {
		tr.t.Fatal(err)
	}
}

func eventually(t *testing.T, what string, ok func() bool) {
	t.Helper()
	for i := 0; i < 60; i++ {
		if ok() {
			return
		}
		time.Sleep(50 * time.Millisecond)
	}
	t.Fatalf("não aconteceu: %s", what)
}

func (s *svc) state() string {
	for _, f := range strings.Fields(s.mustOK("status")) {
		if strings.HasPrefix(f, "state=") {
			return strings.TrimPrefix(f, "state=")
		}
	}
	return "?"
}

// Intenção: o ícone é o que o usuário vê; tem de ser uma bolinha cinza parado e verde tocando, não um ícone do tema (o
// serviço não depende de tema nenhum) nem um ícone que não muda.
func TestBandeja_IconeMostraOEstado(t *testing.T) {
	tr := startTray(t)
	tr.load(10, colors(2))
	if _, r, g, b := tr.centerPixel(); [3]byte{r, g, b} != [3]byte{0x8e, 0x8e, 0x93} {
		t.Errorf("parado devia ser cinza: %x %x %x", r, g, b)
	}
	tr.mustOK("play")
	eventually(t, "ícone verde tocando", func() bool { _, r, g, b := tr.centerPixel(); return [3]byte{r, g, b} == [3]byte{0x34, 0xc7, 0x59} })
	if a, _, _, _ := tr.centerPixel(); a != 255 {
		t.Errorf("o centro da bolinha devia ser opaco: alfa %d", a)
	}
	tr.mustOK("stop")
	eventually(t, "ícone cinza de novo", func() bool { _, r, _, _ := tr.centerPixel(); return r == 0x8e })
	if got := tr.item.Call(sniIface+".Scroll", 0, int32(1), "vertical").Err; got != nil {
		t.Errorf("Scroll devia ser aceito e ignorado: %v", got)
	}
}

// Intenção: o host (Quickshell, waybar) guarda o ícone e o menu e só os relê quando recebe o sinal. Se o serviço mudar de
// estado e não avisar, a bandeja fica mostrando "parado" com o teclado tocando.
func TestBandeja_AvisaOHostQuandoOEstadoMuda(t *testing.T) {
	tr := startTray(t)
	tr.load(10, colors(2))
	for _, m := range []string{sniIface, menuIface} {
		if err := tr.bus.AddMatchSignal(dbus.WithMatchInterface(m)); err != nil {
			t.Fatal(err)
		}
	}
	sig := make(chan *dbus.Signal, 16)
	tr.bus.Signal(sig)
	tr.mustOK("play")
	got := map[string]bool{}
	deadline := time.After(2 * time.Second)
	for !(got["NewIcon"] && got["NewToolTip"] && got["LayoutUpdated"]) {
		select {
		case s := <-sig:
			got[s.Name[strings.LastIndex(s.Name, ".")+1:]] = true
		case <-deadline:
			t.Fatalf("faltou avisar o host; recebidos: %v", got)
		}
	}
}

// Intenção: clique esquerdo alterna tocar/parar sem abrir janela; sem nada carregado não derruba nada e a dica explica.
func TestBandeja_CliqueAlternaTocarEParar(t *testing.T) {
	tr := startTray(t)
	if err := tr.item.Call(sniIface+".Activate", 0, int32(0), int32(0)).Err; err != nil {
		t.Fatal(err)
	}
	if st := tr.state(); st != "stopped" {
		t.Errorf("sem nada carregado o clique não toca: %s", st)
	}
	if d := tr.tooltip(); !strings.Contains(d, "nada carregado") {
		t.Errorf("a dica devia explicar por que não tocou: %q", d)
	}
	tr.load(10, colors(2))
	tr.item.Call(sniIface+".Activate", 0, int32(0), int32(0))
	if st := tr.state(); st != "playing" {
		t.Fatalf("o clique devia tocar: %s", st)
	}
	if d := tr.tooltip(); !strings.Contains(d, "Tocando") {
		t.Errorf("dica tocando: %q", d)
	}
	tr.item.Call(sniIface+".Activate", 0, int32(0), int32(0))
	if st := tr.state(); st != "stopped" {
		t.Errorf("o segundo clique devia parar: %s", st)
	}
}

// Intenção: o menu é o único jeito de fechar o serviço pela bandeja (ele só fecha quando o usuário manda), e o rótulo de
// tocar/parar tem de acompanhar o estado.
func TestBandeja_MenuTemTocarAbrirESair(t *testing.T) {
	marker := filepath.Join(t.TempDir(), "aberto")
	tr := startTray(t, "--app", "touch "+marker)
	tr.load(10, colors(2))
	if got := strings.Join(tr.labels(), "|"); got != "Tocar|Abrir K500GUI|Sair" {
		t.Fatalf("menu parado: %s", got)
	}
	tr.click(1)
	if st := tr.state(); st != "playing" {
		t.Fatalf("o item Tocar devia tocar: %s", st)
	}
	if got := tr.labels()[0]; got != "Parar" {
		t.Errorf("tocando, o item devia dizer Parar: %s", got)
	}
	tr.click(2)
	eventually(t, "o app ser aberto", func() bool { _, err := os.Stat(marker); return err == nil })
	tr.click(3)
	done := make(chan error, 1)
	go func() { done <- tr.cmd.Wait() }()
	select {
	case <-done:
	case <-time.After(2 * time.Second):
		t.Fatal("Sair do menu não fechou o serviço")
	}
}

// Intenção: clique do meio abre o app; sem --app o serviço não sabe qual abrir e diz isso em vez de ficar mudo.
func TestBandeja_CliqueDoMeioAbreOApp(t *testing.T) {
	marker := filepath.Join(t.TempDir(), "aberto")
	tr := startTray(t, "--app", "touch "+marker)
	tr.item.Call(sniIface+".SecondaryActivate", 0, int32(0), int32(0))
	eventually(t, "o app ser aberto", func() bool { _, err := os.Stat(marker); return err == nil })

	sem := startTray(t)
	if got := strings.Join(sem.labels(), "|"); got != "Tocar|Sair" {
		t.Errorf("sem --app o menu não devia oferecer Abrir: %s", got)
	}
	sem.item.Call(sniIface+".SecondaryActivate", 0, int32(0), int32(0))
	if d := sem.tooltip(); !strings.Contains(d, "--app") {
		t.Errorf("sem --app a dica devia explicar: %q", d)
	}
}

// Intenção: se o host da bandeja só sobe depois do serviço (ou reinicia), o ícone volta sozinho. Sem isso o serviço ficaria
// invisível e sem como ser fechado.
func TestBandeja_RegistraQuandoOHostAparecerDepois(t *testing.T) {
	addr := privateBus(t)
	conn := connect(t, addr)
	startOn(t, addr)
	time.Sleep(300 * time.Millisecond) // o serviço já subiu, e não há host
	h := &fakeHost{registered: make(chan string, 4)}
	h.serve(t, conn)
	select {
	case name := <-h.registered:
		if !strings.HasPrefix(name, sniIface+"-") {
			t.Errorf("nome registrado estranho: %s", name)
		}
	case <-time.After(3 * time.Second):
		t.Fatal("o serviço não se registrou quando o host apareceu")
	}
}

// Intenção: erro de USB aparece no ícone (vermelho) e na dica, não só no log: é como o usuário descobre que o live parou.
func TestBandeja_ErroApareceNoIcone(t *testing.T) {
	addr := privateBus(t)
	conn := connect(t, addr)
	h := &fakeHost{registered: make(chan string, 4)}
	h.serve(t, conn)
	// sem --dry-run e sem teclado (nem permissão): play falha ao abrir o USB
	dir := t.TempDir()
	sock := filepath.Join(dir, "s.sock")
	cmd := exec.Command(binary, "--socket", sock)
	cmd.Env = append(os.Environ(), "DBUS_SESSION_BUS_ADDRESS="+addr)
	if err := cmd.Start(); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { cmd.Process.Kill(); cmd.Wait() })
	var name string
	select {
	case name = <-h.registered:
	case <-time.After(3 * time.Second):
		t.Fatal("sem registro")
	}
	if out, err := exec.Command(binary, "--socket", sock, "ctl", "load", writeFrames(t, dir)).CombinedOutput(); err != nil {
		t.Fatalf("%s", out)
	}
	exec.Command(binary, "--socket", sock, "ctl", "play").Run()
	if hasKeyboard() {
		t.Skip("há um teclado 258a:0049 plugado e com permissão: o play não falha aqui; o erro é coberto sem teclado")
	}
	tr := &tray{svc: &svc{t: t}, item: conn.Object(name, "/StatusNotifierItem")}
	if _, r, g, _ := tr.centerPixel(); r != 0xff || g != 0x45 {
		t.Errorf("o ícone devia ficar vermelho no erro: %x %x", r, g)
	}
	if d := tr.tooltip(); !strings.Contains(d, "Erro") {
		t.Errorf("a dica devia mostrar o erro: %q", d)
	}
}

func writeFrames(t *testing.T, dir string) string {
	t.Helper()
	data, err := pack.EncodeLiveFrames("60%", 10, colors(2))
	if err != nil {
		t.Fatal(err)
	}
	p := filepath.Join(dir, "a.k5frames")
	if err := os.WriteFile(p, data, 0o600); err != nil {
		t.Fatal(err)
	}
	return p
}

func hasKeyboard() bool {
	out, _ := exec.Command("sh", "-c", "[ -w /dev/bus/usb/$(lsusb -d 258a:0049 | sed -E 's/Bus 0*([0-9]+) Device 0*([0-9]+).*/\\1\\/\\2/' | awk -F/ '{printf \"%03d/%03d\", $1, $2}') ] && echo sim").Output()
	return strings.TrimSpace(string(out)) == "sim"
}
