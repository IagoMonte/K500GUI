package main

import (
	"context"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"time"

	"github.com/IagoMonte/K500GUI/internal/actions"
	"github.com/IagoMonte/K500GUI/internal/hardware"
	"github.com/IagoMonte/K500GUI/internal/keyboard"
	"github.com/IagoMonte/K500GUI/internal/pack"
	"github.com/IagoMonte/K500GUI/internal/profile"
	"github.com/wailsapp/wails/v2/pkg/runtime"
)

// App é o que o frontend enxerga via bindings do Wails.
type App struct {
	ctx        context.Context
	applied    profile.State
	exportRoot string      // onde o Aplicar gera os .hex (cópia do que vai ao teclado)
	usb        *usbSession // nil = só gera os .hex (testes e desenvolvimento sem teclado)
	live       liveService // serviço de live (k500live); nil = sem live (testes)
	liveDir    string      // onde fica o .k5frames atual que o serviço lê
	dataDir    string      // raiz do que o app salva (persist.go)
	galleryDir string      // animações salvas (.k5live)

	sessionMu  sync.Mutex
	sessionSeq int64 // última foto da sessão gravada

	// Modal de permissão: o Go emite o evento e espera o frontend responder por AnswerPermission.
	emit      func(event string, data any)
	askMu     sync.Mutex // um modal por vez
	pendingMu sync.Mutex
	pending   chan string
	buttons   []string
}

func NewApp() *App {
	root, err := os.UserConfigDir()
	if err != nil {
		root = os.TempDir()
	}
	a := newAppWithRoot(filepath.Join(root, "k500gui", "export"))
	a.usb = newUSBSession(a.realUSBDeps())
	a.live = newLiveService()
	a.liveDir = filepath.Join(root, "k500gui", "live")
	a.dataDir = filepath.Join(root, "k500gui")
	a.galleryDir = filepath.Join(a.dataDir, "LiveModeGallery")
	return a
}

// realUSBDeps liga a sessão USB ao libusb, ao polkit e ao diálogo nativo do Wails.
func (a *App) realUSBDeps() usbDeps {
	return usbDeps{
		newDirect:   func() hardware.Transport { return hardware.OpenLibusb() },
		installRule: hardware.InstallUdevRule,
		removeRule:  hardware.RemoveUdevRule,
		ruleInstalled: func() bool {
			_, err := os.Stat(hardware.UdevRuleInfo().Path)
			return err == nil
		},
		startHelper: func() (helperTransport, error) {
			h, err := hardware.StartElevatedHelper()
			if err != nil {
				return nil, err
			}
			return h, nil
		},
		ask:  a.askModal,
		wait: time.Sleep,
		now:  time.Now,
	}
}

func newAppWithRoot(root string) *App {
	return &App{applied: profile.Initial(), exportRoot: root, liveDir: filepath.Join(root, "live"), dataDir: root, galleryDir: filepath.Join(root, "LiveModeGallery")}
}

func (a *App) startup(ctx context.Context) {
	a.ctx = ctx
	a.emit = func(event string, data any) { runtime.EventsEmit(ctx, event, data) }
	if a.live != nil { // o serviço de live abre junto com a GUI e só fecha quando o usuário mandar
		go func() {
			if err := a.live.Ensure(); err != nil {
				fmt.Fprintln(os.Stderr, "live:", err)
			}
		}()
	}
}

// showWindow traz a janela de volta (outra instância do app foi aberta, p. ex. pelo ícone do serviço de live).
func (a *App) showWindow() {
	if a.ctx == nil {
		return
	}
	runtime.WindowUnminimise(a.ctx)
	runtime.WindowShow(a.ctx)
}

// beforeClose segura a janela enquanto o teclado grava: fechar no meio deixaria a flash pela metade.
func (a *App) beforeClose(context.Context) bool { return a.usb != nil && a.usb.writing.Load() > 0 }

// shutdown encerra o helper elevado, se houver.
func (a *App) shutdown(context.Context) {
	if a.usb != nil {
		_ = a.usb.Close()
	}
}

// Layouts devolve todos os formatos de teclado (60/65/70/100).
func (a *App) Layouts() map[string]keyboard.Layout { return keyboard.All() }

// InitialState devolve o estado que o teclado tem hoje (por ora, o de exemplo do mockup).
func (a *App) InitialState() profile.State { return a.applied.Clone() }

// Apply gera os 3 .hex do perfil da aba ativa em <exportRoot>/<n>-<nome>/ e devolve essa pasta.
// Passa por pack.Build (valida o estado, monta os pacotes, com macros se há tecla vinculada) e pelo guard antes de
// escrever qualquer arquivo e envia os mesmos 3 pacotes ao teclado (se o USB estiver ligado).
// O estado só vira "aplicado" depois que o teclado recebeu; se o envio falha, os .hex ficam e o erro diz onde.
func (a *App) Apply(s profile.State, active int) (string, error) {
	pk, err := pack.Build(s, active)
	if err != nil {
		return "", err
	}
	dir := filepath.Join(a.exportRoot, fmt.Sprintf("%d-%s", active+1, safeName(s.Profiles[active].Name)))
	if _, err := hardware.ExportProfileWithMacros(dir, pk.Macro, pk.KeyMap, pk.Color, pk.Effect); err != nil {
		return "", err
	}
	if a.usb != nil {
		if a.usb.link.TooSoon() { // recusa antes de parar o live à toa
			return dir, fmt.Errorf("o teclado não recebeu (arquivos em %s): %w", dir, hardware.ErrTooSoon)
		}
		// O live é o dono do teclado enquanto toca: para e solta o USB antes de gravar. Não retoma sozinho (o perfil novo
		// foi escolha do usuário); ele manda tocar de novo se quiser.
		if a.live != nil {
			if err := a.live.Stop(); err != nil {
				return dir, fmt.Errorf("não consegui parar o live antes de gravar (arquivos em %s): %w", dir, err)
			}
		}
		if err := a.usb.WriteProfileWithMacros(pk.Macro, pk.KeyMap, pk.Color, pk.Effect); err != nil {
			return dir, fmt.Errorf("o teclado não recebeu (arquivos em %s): %w", dir, err)
		}
	}
	a.applied = s.Clone()
	return dir, nil
}

// safeName deixa só letras, números, - e _ : o nome do perfil nunca vira caminho.
func safeName(name string) string {
	var b strings.Builder
	for _, r := range name {
		switch {
		case r >= 'a' && r <= 'z', r >= 'A' && r <= 'Z', r >= '0' && r <= '9', r == '-', r == '_':
			b.WriteRune(r)
		default:
			b.WriteByte('_')
		}
	}
	out := strings.Trim(b.String(), "_.")
	if out == "" {
		return "perfil"
	}
	if len(out) > 40 {
		out = out[:40]
	}
	return out
}

// Applied é o último estado aplicado com sucesso.
func (a *App) Applied() profile.State { return a.applied.Clone() }

// Sizes devolve os formatos na ordem do seletor de layout.
func (a *App) Sizes() []string { return keyboard.Sizes }

// Modes devolve os modos de LED (estático + efeitos nativos) para o seletor da UI.
func (a *App) Modes() []profile.Mode { return profile.ModeList() }

// KeyData devolve, por formato e tecla, o que a UI precisa para o keyMap (marca "modificada" etc.).
func (a *App) KeyData() map[string]map[string]pack.KeyInfo { return pack.KeyData() }

// Actions devolve o catálogo de ações (a lista que o usuário arrasta para as teclas).
func (a *App) Actions() []actions.Action { return actions.Catalog() }

// MacroKeys devolve as ações que o editor de macro oferece como passo.
func (a *App) MacroKeys() []actions.Action { return profile.MacroKeys() }

// MacroCheck é o que o editor de macro mostra enquanto se edita: espaço usado no slot e o motivo de recusa.
type MacroCheck struct {
	Bytes int    `json:"bytes"`
	Max   int    `json:"max"`
	Error string `json:"error"`
}

// CheckMacro diz se a macro caberia no teclado, com o mesmo critério do Aplicar. Macro sem passos é válida.
func (a *App) CheckMacro(m profile.Macro) MacroCheck {
	c := MacroCheck{Bytes: m.Bytes(), Max: profile.MaxMacroBytes}
	if m.Cycles < 1 || m.Cycles > 255 {
		c.Error = fmt.Sprintf("ciclos %d fora de 1..255", m.Cycles)
	} else if len(m.Steps) > 0 {
		if _, err := m.Slot(); err != nil {
			c.Error = err.Error()
		}
	}
	return c
}

// BrowserCodes devolve a tabela KeyboardEvent.code -> ID de ação, para remapear apertando a tecla.
func (a *App) BrowserCodes() map[string]string { return actions.BrowserCodes() }

// askModal pede ao frontend que mostre o modal de permissão e espera a escolha. Só aceita um dos
// botões oferecidos (qualquer outra coisa vira Cancelar). Fechar o app também cancela.
func (a *App) askModal(p permissionPrompt) (string, error) {
	if a.emit == nil {
		return choiceCancel, nil
	}
	a.askMu.Lock()
	defer a.askMu.Unlock()
	ch := make(chan string, 1)
	a.pendingMu.Lock()
	a.pending, a.buttons = ch, p.Buttons
	a.pendingMu.Unlock()
	defer func() {
		a.pendingMu.Lock()
		a.pending, a.buttons = nil, nil
		a.pendingMu.Unlock()
	}()
	a.emit("permission:ask", p)
	var done <-chan struct{}
	if a.ctx != nil {
		done = a.ctx.Done()
	}
	select {
	case c := <-ch:
		return c, nil
	case <-done:
		return choiceCancel, nil
	}
}

// AnswerPermission é chamada pelo modal da UI com o botão escolhido.
func (a *App) AnswerPermission(choice string) {
	a.pendingMu.Lock()
	defer a.pendingMu.Unlock()
	if a.pending == nil {
		return
	}
	for _, b := range a.buttons {
		if b == choice {
			select {
			case a.pending <- choice:
			default:
			}
			return
		}
	}
	select { // escolha que não é um botão oferecido: cancela
	case a.pending <- choiceCancel:
	default:
	}
}

// UdevRuleInstalled diz se a regra udev do app está instalada (mostra o botão "Remover regra").
func (a *App) UdevRuleInstalled() bool { return a.usb != nil && a.usb.RuleInstalled() }

// RemoveUdevRule pergunta (modal) e remove a regra udev. Só vale ao reconectar o teclado ou reiniciar.
func (a *App) RemoveUdevRule() error {
	if a.usb == nil {
		return fmt.Errorf("USB desligado")
	}
	return a.usb.RemoveRule()
}
