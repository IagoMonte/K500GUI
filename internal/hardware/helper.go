package hardware

import (
	"bufio"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"os"
	"os/exec"
	"path/filepath"
	"sync"

	"github.com/IagoMonte/K500GUI/internal/flashmap"
)

// Modos de elevação do próprio binário (rodados por `pkexec <binário> <flag>`).
const (
	flagUSBHelper = "--usb-helper"
)

// ErrElevationDenied: o usuário cancelou (ou errou) a senha do polkit.
var ErrElevationDenied = errors.New("elevação de permissão negada ou cancelada")

// Protocolo: uma linha JSON por pedido e uma por resposta. Só carrega transfers; o helper
// reaplica flashmap.CheckTransfer antes de tocar no USB (não confia no app sem privilégio).
type helperRequest struct {
	BM   byte   `json:"bm"`
	Req  byte   `json:"req"`
	WV   uint16 `json:"wv"`
	WI   uint16 `json:"wi"`
	Data []byte `json:"data"`
}

type helperResponse struct {
	OK   bool   `json:"ok"`
	Err  string `json:"err,omitempty"`
	Code string `json:"code,omitempty"` // "permission" | "nodevice"
}

const maxHelperLine = 64 * 1024

// RunHelper é o lado privilegiado: lê pedidos de in, valida, envia ao Transport e responde em out.
// Devolve nil no EOF de in.
func RunHelper(in io.Reader, out io.Writer, t Transport) error {
	sc := bufio.NewScanner(in)
	sc.Buffer(make([]byte, 0, 4096), maxHelperLine)
	enc := json.NewEncoder(out)
	for sc.Scan() {
		var rq helperRequest
		var resp helperResponse
		if err := json.Unmarshal(sc.Bytes(), &rq); err != nil {
			resp = helperResponse{Err: "pedido malformado"}
		} else {
			resp = handleHelperRequest(rq, t)
		}
		if err := enc.Encode(resp); err != nil {
			return err
		}
	}
	return sc.Err()
}

func handleHelperRequest(rq helperRequest, t Transport) helperResponse {
	tr := flashmap.Transfer{BmRequestType: rq.BM, BRequest: rq.Req, WValue: rq.WV, WIndex: rq.WI, Data: rq.Data}
	if err := flashmap.CheckTransfer(tr); err != nil {
		return helperResponse{Err: err.Error()}
	}
	if err := t.Control(tr); err != nil {
		resp := helperResponse{Err: err.Error()}
		switch {
		case errors.Is(err, ErrPermission):
			resp.Code = "permission"
		case errors.Is(err, ErrNoDevice):
			resp.Code = "nodevice"
		}
		return resp
	}
	return helperResponse{OK: true}
}

// HelperClient é um Transport que manda os transfers para o helper privilegiado.
type HelperClient struct {
	mu  sync.Mutex
	r   *bufio.Reader
	w   io.WriteCloser
	enc *json.Encoder
	cmd *exec.Cmd // nil nos testes
}

func NewHelperClient(r io.Reader, w io.WriteCloser) *HelperClient {
	return &HelperClient{r: bufio.NewReaderSize(r, maxHelperLine), w: w, enc: json.NewEncoder(w)}
}

func (c *HelperClient) Control(t flashmap.Transfer) error {
	c.mu.Lock()
	defer c.mu.Unlock()
	rq := helperRequest{BM: t.BmRequestType, Req: t.BRequest, WV: t.WValue, WI: t.WIndex, Data: t.Data}
	if err := c.enc.Encode(rq); err != nil {
		return fmt.Errorf("helper indisponível: %w", err)
	}
	line, err := c.r.ReadBytes('\n')
	if err != nil {
		return fmt.Errorf("helper encerrou: %w", err)
	}
	var resp helperResponse
	if err := json.Unmarshal(line, &resp); err != nil {
		return fmt.Errorf("resposta do helper ilegível: %w", err)
	}
	switch {
	case resp.OK:
		return nil
	case resp.Code == "permission":
		return fmt.Errorf("%s: %w", resp.Err, ErrPermission)
	case resp.Code == "nodevice":
		return fmt.Errorf("%s: %w", resp.Err, ErrNoDevice)
	default:
		return errors.New(resp.Err)
	}
}

// Close encerra o helper (fechar o stdin faz RunHelper sair) e espera o processo, se houver.
func (c *HelperClient) Close() error {
	c.mu.Lock()
	defer c.mu.Unlock()
	err := c.w.Close()
	if c.cmd != nil {
		_ = c.cmd.Wait()
	}
	return err
}

// elevatedArgs monta o comando que o pkexec roda. pkexec exige caminho absoluto.
func elevatedArgs(self, flag string) []string {
	if !filepath.IsAbs(self) {
		return nil
	}
	return []string{self, flag}
}

// StartElevatedHelper pede a senha ao polkit e sobe `<este binário> --usb-helper` como root.
// O prompt acontece uma vez por chamada; o helper vive até Close. Cancelar vira ErrElevationDenied.
func StartElevatedHelper() (*HelperClient, error) {
	self, err := os.Executable()
	if err != nil {
		return nil, err
	}
	args := elevatedArgs(self, flagUSBHelper)
	if args == nil {
		return nil, fmt.Errorf("caminho do executável não é absoluto: %q", self)
	}
	cmd := exec.Command("pkexec", args...)
	stdin, err := cmd.StdinPipe()
	if err != nil {
		return nil, err
	}
	stdout, err := cmd.StdoutPipe()
	if err != nil {
		return nil, err
	}
	if err := cmd.Start(); err != nil {
		return nil, fmt.Errorf("pkexec indisponível: %w", err)
	}
	c := NewHelperClient(stdout, stdin)
	c.cmd = cmd
	return c, nil
}

// elevated erros do pkexec: 126 = usuário cancelou/sem autorização, 127 = falha de autenticação.
func isElevationDenied(err error) bool {
	var ee *exec.ExitError
	return errors.As(err, &ee) && (ee.ExitCode() == 126 || ee.ExitCode() == 127)
}

// HelperMain é o ponto de entrada do binário quando chamado com --usb-helper (já como root).
func HelperMain() error {
	t := OpenLibusb()
	defer t.Close()
	return RunHelper(os.Stdin, os.Stdout, t)
}
