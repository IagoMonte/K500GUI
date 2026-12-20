package main

import (
	"errors"
	"fmt"
	"io"
	"sync"
	"sync/atomic"
	"time"

	"github.com/IagoMonte/K500GUI/internal/flashmap"
	"github.com/IagoMonte/K500GUI/internal/hardware"
)

// Respostas do modal de permissão (também são os rótulos dos botões).
const (
	choicePermanent = "Instalar regra permanente"
	choiceTemporary = "Só desta vez"
	choiceRemove    = "Remover regra"
	choiceCancel    = "Cancelar"
)

const (
	reopenAttempts = 10
	reopenWait     = 300 * time.Millisecond // udev aplica a permissão de forma assíncrona
)

// helperTransport é o helper elevado: um Transport que também precisa ser encerrado.
type helperTransport interface {
	hardware.Transport
	io.Closer
}

// permissionPrompt é o que o modal da UI mostra (vai como payload do evento).
type permissionPrompt struct {
	Title   string   `json:"title"`
	Message string   `json:"message"`
	Rule    string   `json:"rule"` // texto exato da regra udev, mostrado em bloco monoespaçado
	Buttons []string `json:"buttons"`
}

// askFunc mostra o prompt e devolve o rótulo do botão escolhido.
type askFunc func(permissionPrompt) (string, error)

// usbDeps isola tudo que toca o sistema (libusb, polkit, diálogo), para testar o fluxo sem hardware.
type usbDeps struct {
	newDirect     func() hardware.Transport
	ask           askFunc
	installRule   func() error
	removeRule    func() error
	ruleInstalled func() bool
	startHelper   func() (helperTransport, error)
	wait          func(time.Duration)
	now           func() time.Time
}

// usbSession é o USB do app: abre direto; se faltar permissão, deixa o usuário escolher entre
// instalar a regra udev (permanente) ou elevar só esta execução. Nunca altera o sistema sozinha.
type usbSession struct {
	deps usbDeps
	link *hardware.Link

	op      sync.Mutex   // uma gravação ou pedido de permissão por vez
	writing atomic.Int32 // gravação na flash em andamento (não conta a espera pelo modal)
	mu      sync.Mutex
	cur     hardware.Transport
	closer  io.Closer // helper elevado, se houver
}

func newUSBSession(d usbDeps) *usbSession {
	u := &usbSession{deps: d, cur: d.newDirect()}
	u.link = hardware.NewLinkWithClock(swap{u}, d.now)
	return u
}

// swap deixa o Link apontar sempre para o transporte atual (direto ou helper).
type swap struct{ u *usbSession }

func (s swap) Control(t flashmap.Transfer) error {
	s.u.mu.Lock()
	cur := s.u.cur
	s.u.mu.Unlock()
	return cur.Control(t)
}

// Release repassa ao transporte atual o pedido de devolver o teclado (o Link o chama depois de gravar). O helper elevado
// não tem Release: ele é outro processo, e só vale para o "Só desta vez", que o serviço de live não usa.
func (s swap) Release() {
	s.u.mu.Lock()
	cur := s.u.cur
	s.u.mu.Unlock()
	if r, ok := cur.(interface{ Release() }); ok {
		r.Release()
	}
}

func (u *usbSession) setTransport(t hardware.Transport, c io.Closer) {
	u.mu.Lock()
	defer u.mu.Unlock()
	if u.closer != nil {
		_ = u.closer.Close()
	}
	u.cur, u.closer = t, c
}

// WriteProfile grava o perfil; se faltar permissão, conduz o usuário e tenta de novo uma vez.
func (u *usbSession) WriteProfile(keyMap, color, effect []byte) error {
	return u.WriteProfileWithMacros(nil, keyMap, color, effect)
}

// WriteProfileWithMacros é o WriteProfile de um perfil com macro (macro nil = sem macro).
func (u *usbSession) WriteProfileWithMacros(macro, keyMap, color, effect []byte) error {
	u.op.Lock()
	defer u.op.Unlock()
	write := func() error {
		u.writing.Add(1)
		defer u.writing.Add(-1)
		return u.link.WriteProfileWithMacros(macro, keyMap, color, effect)
	}
	err := write()
	if !errors.Is(err, hardware.ErrPermission) {
		return err
	}
	if err := u.askPermission(); err != nil {
		return err
	}
	// O udev aplica a permissão de forma assíncrona. Falta de permissão não gasta o intervalo da
	// flash (nada foi enviado), então repetir é seguro.
	for i := 0; i < reopenAttempts; i++ {
		if err = write(); !errors.Is(err, hardware.ErrPermission) {
			return err
		}
		u.deps.wait(reopenWait)
	}
	return err
}

func (u *usbSession) grantPermission() error {
	u.op.Lock()
	defer u.op.Unlock()
	return u.askPermission()
}

func (u *usbSession) askPermission() error {
	info := hardware.UdevRuleInfo()
	choice, err := u.deps.ask(permissionPrompt{
		Title: "Permissão para acessar o teclado",
		Message: "O sistema não deixa este usuário acessar o teclado USB.\n\n" +
			choicePermanent + ": grava " + info.Path + " (libera só o K500-B61 para o usuário da sessão) e pede a senha uma vez. Depois o app abre o teclado sem pedir senha.\n\n" +
			choiceTemporary + ": pede a senha agora e roda um auxiliar elevado enquanto o app estiver aberto. Nada é gravado no sistema.",
		Rule:    info.Content,
		Buttons: []string{choicePermanent, choiceTemporary, choiceCancel},
	})
	if err != nil {
		return err
	}
	switch choice {
	case choicePermanent:
		if err := u.deps.installRule(); err != nil {
			return err
		}
		u.setTransport(u.deps.newDirect(), nil)
		return nil
	case choiceTemporary:
		h, err := u.deps.startHelper()
		if err != nil {
			return err
		}
		u.setTransport(h, h)
		return nil
	default:
		return fmt.Errorf("permissão não concedida: %w", hardware.ErrPermission)
	}
}

// RuleInstalled diz se a regra udev do app existe (a UI só mostra "Remover regra" se sim).
func (u *usbSession) RuleInstalled() bool {
	return u.deps.ruleInstalled != nil && u.deps.ruleInstalled()
}

// RemoveRule remove a regra udev depois de confirmar. O acesso já concedido (ACL no nó do
// dispositivo) só cai quando o teclado for reconectado ou o PC reiniciado: o aviso é obrigatório.
func (u *usbSession) RemoveRule() error {
	info := hardware.UdevRuleInfo()
	choice, err := u.deps.ask(permissionPrompt{
		Title: "Remover regra de acesso ao teclado",
		Message: "Remove " + info.Path + " (pede a senha).\n\n" +
			"Atenção: o acesso já concedido só deixa de valer quando o teclado for desconectado e reconectado, ou o PC for reiniciado. " +
			"Até lá o app continua abrindo o teclado. Depois disso, ele volta a pedir permissão ao aplicar.",
		Buttons: []string{choiceRemove, choiceCancel},
	})
	if err != nil || choice != choiceRemove {
		return err
	}
	return u.deps.removeRule()
}

// Close encerra o helper elevado, se houver.
func (u *usbSession) Close() error {
	u.mu.Lock()
	defer u.mu.Unlock()
	if u.closer != nil {
		err := u.closer.Close()
		u.closer = nil
		return err
	}
	return nil
}
