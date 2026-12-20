// Package livesvc é o lado do app para o serviço de live (native/k500live): fala o protocolo do socket e inicia o serviço.
// O serviço é o único dono do USB para o live; o app nunca toca o teclado para isso, só manda comandos.
package livesvc

import (
	"errors"
	"fmt"
	"net"
	"os"
	"os/exec"
	"path/filepath"
	"strconv"
	"strings"
	"syscall"
	"time"
)

// ErrNotRunning: não há serviço ouvindo no socket.
var ErrNotRunning = errors.New("o serviço de live (k500live) não está rodando")

// Rejected é uma recusa do serviço ("err ..."): Msg é o motivo, em português, pronto para mostrar.
type Rejected struct{ Msg string }

func (r *Rejected) Error() string { return r.Msg }

// IsPermission diz se a recusa é falta de permissão no USB (o app então oferece a regra udev). A frase vem de
// native/k500live/k500live.c (usb_open): mudar lá exige mudar aqui.
func IsPermission(err error) bool {
	var r *Rejected
	return errors.As(err, &r) && strings.Contains(r.Msg, "sem permissão")
}

// Status é o estado do serviço. Running=false: o serviço não está de pé.
type Status struct {
	Running bool   `json:"running"`
	State   string `json:"state"` // stopped, playing ou error
	Frames  int    `json:"frames"`
	FPS     int    `json:"fps"`
	Sent    uint64 `json:"sent"`
	Error   string `json:"error"`
}

// Service aponta para um serviço: o socket, o binário (para iniciar) e o comando que reabre o app (clique do meio na bandeja).
type Service struct {
	Socket string
	Binary string
	AppCmd string
	Wait   time.Duration // quanto esperar o socket depois de iniciar (padrão 3 s)
}

// DefaultSocket é o mesmo caminho padrão do serviço.
func DefaultSocket() string {
	d := os.Getenv("XDG_RUNTIME_DIR")
	if d == "" {
		d = "/tmp"
	}
	return filepath.Join(d, "k500live.sock")
}

// FindBinary procura o k500live ao lado do executável do app (dir) e depois no PATH.
func FindBinary(dir string) (string, error) {
	p := filepath.Join(dir, "k500live")
	if st, err := os.Stat(p); err == nil && !st.IsDir() {
		return p, nil
	}
	if p, err := exec.LookPath("k500live"); err == nil {
		return p, nil
	}
	return "", fmt.Errorf("k500live não encontrado ao lado do app (%s) nem no PATH", dir)
}

// Do manda um comando e devolve a resposta sem o "ok". Recusa vira *Rejected; sem serviço, ErrNotRunning.
func (s *Service) Do(cmd string) (string, error) {
	c, err := net.DialTimeout("unix", s.Socket, time.Second)
	if err != nil {
		return "", fmt.Errorf("%w (%v)", ErrNotRunning, err)
	}
	defer c.Close()
	c.SetDeadline(time.Now().Add(5 * time.Second)) // play abre o USB: pode demorar um pouco
	if _, err := fmt.Fprintf(c, "%s\n", cmd); err != nil {
		return "", err
	}
	buf := make([]byte, 1024)
	n, err := c.Read(buf)
	if err != nil {
		return "", fmt.Errorf("sem resposta do serviço: %w", err)
	}
	reply := strings.TrimSpace(string(buf[:n]))
	switch {
	case reply == "ok":
		return "", nil
	case strings.HasPrefix(reply, "ok "):
		return reply[3:], nil
	case strings.HasPrefix(reply, "err "):
		return "", &Rejected{Msg: reply[4:]}
	}
	return "", fmt.Errorf("resposta inesperada do serviço: %q", reply)
}

func (s *Service) running() bool {
	_, err := s.Do("status")
	return err == nil
}

// Ensure garante o serviço de pé: se já responde, não faz nada; senão inicia o k500live separado do app (ele continua
// vivo quando o app fecha) e espera o socket abrir.
func (s *Service) Ensure() error {
	if s.running() {
		return nil
	}
	args := []string{"--socket", s.Socket}
	if s.AppCmd != "" {
		args = append(args, "--app", s.AppCmd)
	}
	cmd := exec.Command(s.Binary, args...)
	cmd.SysProcAttr = &syscall.SysProcAttr{Setsid: true}
	if err := cmd.Start(); err != nil {
		return fmt.Errorf("não consegui iniciar o k500live (%s): %w", s.Binary, err)
	}
	go cmd.Wait() // colhe o filho se ele sair enquanto o app vive
	wait := s.Wait
	if wait == 0 {
		wait = 3 * time.Second
	}
	for deadline := time.Now().Add(wait); time.Now().Before(deadline); time.Sleep(25 * time.Millisecond) {
		if s.running() {
			return nil
		}
	}
	return fmt.Errorf("o k500live iniciou mas não abriu o socket %s em %s", s.Socket, wait)
}

// Send carrega o .k5frames e manda tocar. O serviço tem de estar de pé (Ensure).
func (s *Service) Send(path string) error {
	if _, err := s.Do("load " + path); err != nil {
		return err
	}
	_, err := s.Do("play")
	return err
}

// Stop para o live e solta o USB. Sem serviço não há o que parar: não é erro (o Aplicar chama isto sempre).
func (s *Service) Stop() error {
	if _, err := s.Do("stop"); err != nil && !errors.Is(err, ErrNotRunning) {
		return err
	}
	return nil
}

// Status lê o estado; serviço desligado é Running=false, sem erro.
func (s *Service) Status() (Status, error) {
	reply, err := s.Do("status")
	if errors.Is(err, ErrNotRunning) {
		return Status{}, nil
	}
	if err != nil {
		return Status{}, err
	}
	st := Status{Running: true}
	if i := strings.Index(reply, " error="); i >= 0 {
		st.Error, reply = reply[i+len(" error="):], reply[:i]
	}
	for _, f := range strings.Fields(reply) {
		k, v, _ := strings.Cut(f, "=")
		switch k {
		case "state":
			st.State = v
		case "frames":
			st.Frames, _ = strconv.Atoi(v)
		case "fps":
			st.FPS, _ = strconv.Atoi(v)
		case "sent":
			st.Sent, _ = strconv.ParseUint(v, 10, 64)
		}
	}
	return st, nil
}
