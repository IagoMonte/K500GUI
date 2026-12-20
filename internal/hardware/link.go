// Package hardware é a camada UI -> teclado. A única forma de falar com o USB é por Link,
// e todo envio passa por flashmap.CheckTransfer antes de chegar ao Transport.
package hardware

import (
	"errors"
	"fmt"
	"sync"
	"time"

	"github.com/IagoMonte/K500GUI/internal/flashmap"
)

// MinProfileInterval é o intervalo mínimo entre gravações de perfil: cada uma grava a flash,
// então nunca pode virar loop.
const MinProfileInterval = 5 * time.Second

var ErrTooSoon = errors.New("gravação de perfil muito próxima da anterior (a flash desgasta)")

// Transport é o USB cru. Implementações reais ficam fora deste pacote e só são alcançáveis
// por um Link, que recusa tudo que o guard não aprova.
type Transport interface {
	Control(flashmap.Transfer) error
}

// PartialWriteError diz quantos pacotes de um perfil já estão na flash quando algo falha.
type PartialWriteError struct {
	Written, Total int
	Err            error
}

func (e *PartialWriteError) Error() string {
	return fmt.Sprintf("perfil parcial na flash (%d de %d pacotes): %v", e.Written, e.Total, e.Err)
}
func (e *PartialWriteError) Unwrap() error { return e.Err }

type Link struct {
	mu        sync.Mutex
	t         Transport
	now       func() time.Time
	lastFlash time.Time
}

func NewLink(t Transport) *Link { return NewLinkWithClock(t, time.Now) }

func NewLinkWithClock(t Transport, now func() time.Time) *Link {
	return &Link{t: t, now: now}
}

func (l *Link) check() error {
	if l.t == nil {
		return errors.New("sem transporte USB")
	}
	return nil
}

func copyOf(b []byte) []byte { return append([]byte(nil), b...) }

func profileTransfer(b []byte) flashmap.Transfer {
	return flashmap.Transfer{BmRequestType: 0x21, BRequest: 0x09, WValue: 0x0305, WIndex: 1, Data: copyOf(b)}
}

// TooSoon diz se uma gravação agora seria recusada pelo intervalo mínimo.
func (l *Link) TooSoon() bool {
	l.mu.Lock()
	defer l.mu.Unlock()
	return !l.lastFlash.IsZero() && l.now().Sub(l.lastFlash) < MinProfileInterval
}

// WriteProfile grava o perfil completo na flash. Tudo ou nada: os 3 pacotes são validados
// (tipo, cabeçalho, catálogo) e conferidos pelo guard antes de o primeiro byte sair.
func (l *Link) WriteProfile(keyMap, color, effect []byte) error {
	return l.WriteProfileWithMacros(nil, keyMap, color, effect)
}

// WriteProfileWithMacros grava um perfil com macro: macro -> KEY_MAP -> RGB_COLOR -> RGB_EFFECT. A ordem
// importa: gravar a macro restaura o KEY_MAP de fábrica, então o KEY_MAP (com os vínculos) vem depois.
// Macro nil = perfil sem macro (3 pacotes).
func (l *Link) WriteProfileWithMacros(macro, keyMap, color, effect []byte) error {
	l.mu.Lock()
	defer l.mu.Unlock()
	if err := l.check(); err != nil {
		return err
	}
	var err error
	transfers := []flashmap.Transfer{profileTransfer(keyMap), profileTransfer(color), profileTransfer(effect)}
	if macro != nil {
		err = flashmap.ValidateProfileSetWithMacros(macro, keyMap, color, effect)
		transfers = append([]flashmap.Transfer{profileTransfer(macro)}, transfers...)
	} else {
		err = flashmap.ValidateProfileSet(keyMap, color, effect)
	}
	if err != nil {
		return fmt.Errorf("perfil recusado: %w", err)
	}
	for _, t := range transfers {
		if err := flashmap.CheckTransfer(t); err != nil {
			return err
		}
	}
	now := l.now()
	if !l.lastFlash.IsZero() && now.Sub(l.lastFlash) < MinProfileInterval {
		return ErrTooSoon
	}
	// Terminou (bem ou mal), o app devolve o teclado: o serviço de live precisa da interface 1 e só um processo a pega.
	if r, ok := l.t.(interface{ Release() }); ok {
		defer r.Release()
	}
	prev := l.lastFlash
	l.lastFlash = now // conta mesmo se falhar: uma tentativa já pode ter gravado
	for i, t := range transfers {
		if err := l.t.Control(t); err != nil {
			if i == 0 && (errors.Is(err, ErrPermission) || errors.Is(err, ErrNoDevice)) {
				l.lastFlash = prev // nada chegou ao teclado: não gasta o intervalo da flash
				return err
			}
			return &PartialWriteError{Written: i, Total: len(transfers), Err: err}
		}
	}
	return nil
}

// SendLive manda um quadro de LED (RAM, Report ID 8). Sem limite de frequência: não grava flash.
func (l *Link) SendLive(frame []byte) error {
	l.mu.Lock()
	defer l.mu.Unlock()
	if err := l.check(); err != nil {
		return err
	}
	t := flashmap.Transfer{BmRequestType: 0x21, BRequest: 0x09, WValue: 0x0308, WIndex: 1, Data: copyOf(frame)}
	if err := flashmap.CheckTransfer(t); err != nil {
		return err
	}
	return l.t.Control(t)
}
