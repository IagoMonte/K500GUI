package hardware

import (
	"errors"
	"fmt"
	"sync"

	"github.com/IagoMonte/K500GUI/internal/flashmap"
)

// Erros que a UI trata de forma especial.
var (
	// ErrPermission: o sistema negou acesso ao USB (falta regra udev ou elevação).
	ErrPermission = errors.New("sem permissão para acessar o teclado USB")
	// ErrNoDevice: o teclado não está plugado (ou sumiu no meio da transferência).
	ErrNoDevice = errors.New("teclado USB não encontrado")
)

// usbHandle é o teclado aberto (interface 1 já reivindicada). A implementação real usa libusb.
type usbHandle interface {
	Control(bm, req byte, wv, wi uint16, data []byte) (int, error)
	Close() error
}

// usbOpenFunc abre o teclado. Devolve ErrPermission / ErrNoDevice (embrulhados ou não) quando couber.
type usbOpenFunc func() (usbHandle, error)

// USBTransport é o Transport real: mantém o handle aberto entre os envios de uma operação e reabre quando o teclado
// reenumera (gravar perfil derruba o handle antigo). Quem terminou a operação chama Release: o handle aberto prende a
// interface 1 e o serviço de live (outro processo) não conseguiria usá-la.
type USBTransport struct {
	mu   sync.Mutex
	open usbOpenFunc
	h    usbHandle
}

func NewUSBTransport(open usbOpenFunc) *USBTransport { return &USBTransport{open: open} }

func (u *USBTransport) ensure() error {
	if u.h != nil {
		return nil
	}
	h, err := u.open()
	if err != nil {
		return err
	}
	u.h = h
	return nil
}

func (u *USBTransport) drop() {
	if u.h != nil {
		_ = u.h.Close()
		u.h = nil
	}
}

func (u *USBTransport) send(t flashmap.Transfer) error {
	if err := u.ensure(); err != nil {
		return err
	}
	n, err := u.h.Control(t.BmRequestType, t.BRequest, t.WValue, t.WIndex, t.Data)
	if err != nil {
		return err
	}
	if n != len(t.Data) {
		return fmt.Errorf("transferência parcial: %d de %d bytes", n, len(t.Data))
	}
	return nil
}

// Control envia o transfer. Se o teclado sumiu (NO_DEVICE, nada foi entregue), reabre e tenta
// uma única vez; qualquer outro erro sobe sem retentativa.
func (u *USBTransport) Control(t flashmap.Transfer) error {
	u.mu.Lock()
	defer u.mu.Unlock()
	err := u.send(t)
	if errors.Is(err, ErrNoDevice) && u.h != nil {
		u.drop()
		err = u.send(t)
	}
	return err
}

// Release devolve a interface e o dispositivo sem encerrar o transporte: o próximo envio reabre sozinho.
func (u *USBTransport) Release() {
	u.mu.Lock()
	defer u.mu.Unlock()
	u.drop()
}

// Close libera a interface e o dispositivo.
func (u *USBTransport) Close() error {
	u.mu.Lock()
	defer u.mu.Unlock()
	var err error
	if u.h != nil {
		err = u.h.Close()
		u.h = nil
	}
	return err
}

// Códigos da libusb (enum libusb_error).
const (
	libusbErrAccess   = -3
	libusbErrNoDevice = -4
	libusbErrNotFound = -5
)

// mapLibusbError traduz o código da libusb. 0 e positivos são sucesso.
func mapLibusbError(code int, op string) error {
	switch {
	case code >= 0:
		return nil
	case code == libusbErrAccess:
		return fmt.Errorf("%s: %w", op, ErrPermission)
	case code == libusbErrNoDevice || code == libusbErrNotFound:
		return fmt.Errorf("%s: %w", op, ErrNoDevice)
	default:
		return fmt.Errorf("%s: erro libusb %d", op, code)
	}
}
