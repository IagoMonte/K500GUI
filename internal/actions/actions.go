// Package actions é o catálogo de ações que uma tecla pode ter (o que a UI oferece e o builder grava).
// Só entra o que foi confirmado no hardware (firmware/FORMATO.md, "CATÁLOGO FINAL DO KEY_MAP").
package actions

import (
	"fmt"

	"github.com/IagoMonte/K500GUI/internal/flashmap"
)

// Categorias, na ordem em que a UI as mostra.
const (
	CatLetters = "Letras"
	CatNumbers = "Números"
	CatPunct   = "Pontuação"
	CatControl = "Controle"
	CatFn      = "Teclas F"
	CatNav     = "Navegação"
	CatNumpad  = "Teclado numérico"
	CatMods    = "Modificadores"
	CatMedia   = "Mídia"
	CatMouse   = "Mouse"
	CatLED     = "LED"
	CatSystem  = "Sistema"
)

// Action é uma ação de tecla. Warn: afeta o teclado todo, a UI avisa antes de atribuir.
type Action struct {
	ID       string         `json:"id"`
	Name     string         `json:"name"`
	Category string         `json:"category"`
	Entry    flashmap.Entry `json:"-"`
	Warn     bool           `json:"warn,omitempty"`
}

var (
	catalog []Action
	byID    = map[string]Action{}
	byEntry = map[flashmap.Entry]Action{}
)

func add(a Action) {
	if _, dup := byID[a.ID]; dup {
		panic("ação repetida: " + a.ID)
	}
	catalog = append(catalog, a)
	byID[a.ID] = a
	byEntry[a.Entry] = a
}

func hid(name, cat string, code byte) {
	add(Action{ID: "key." + name, Name: name, Category: cat, Entry: flashmap.Entry{Type: flashmap.TypeHID, Code: code}})
}

func init() {
	for i := 0; i < 26; i++ {
		hid(string(rune('A'+i)), CatLetters, byte(0x04+i))
	}
	for i, d := range "1234567890" {
		hid(string(d), CatNumbers, byte(0x1e+i))
	}
	for _, p := range []struct {
		n string
		c byte
	}{{"-", 0x2d}, {"=", 0x2e}, {"[", 0x2f}, {"]", 0x30}, {"\\", 0x31}, {";", 0x33}, {"'", 0x34}, {"`", 0x35}, {",", 0x36}, {".", 0x37}, {"/", 0x38}} {
		hid(p.n, CatPunct, p.c)
	}
	for _, p := range []struct {
		n string
		c byte
	}{{"Enter", 0x28}, {"Esc", 0x29}, {"Backspace", 0x2a}, {"Tab", 0x2b}, {"Space", 0x2c}, {"Caps", 0x39}} {
		hid(p.n, CatControl, p.c)
	}
	for i := 1; i <= 12; i++ {
		hid(fmt.Sprintf("F%d", i), CatFn, byte(0x39+i))
	}
	for _, p := range []struct {
		n string
		c byte
	}{{"PrtSc", 0x46}, {"ScrLk", 0x47}, {"Pause", 0x48}, {"Ins", 0x49}, {"Home", 0x4a}, {"PgUp", 0x4b}, {"Del", 0x4c}, {"End", 0x4d},
		{"PgDn", 0x4e}, {"Right", 0x4f}, {"Left", 0x50}, {"Down", 0x51}, {"Up", 0x52}, {"Menu", 0x65}} {
		hid(p.n, CatNav, p.c)
	}
	for _, p := range []struct {
		n string
		c byte
	}{{"NumLock", 0x53}, {"Num/", 0x54}, {"Num*", 0x55}, {"Num-", 0x56}, {"Num+", 0x57}, {"NumEnter", 0x58},
		{"Num1", 0x59}, {"Num2", 0x5a}, {"Num3", 0x5b}, {"Num4", 0x5c}, {"Num5", 0x5d}, {"Num6", 0x5e}, {"Num7", 0x5f},
		{"Num8", 0x60}, {"Num9", 0x61}, {"Num0", 0x62}, {"Num.", 0x63}, {"Num,", 0x85}} {
		hid(p.n, CatNumpad, p.c)
	}
	// Teclas extras que existem no KEY_MAP de fábrica (matriz compartilhada entre modelos).
	hid("ISO \\", CatPunct, 0x64)
	hid("Intl 1", CatControl, 0x87)
	hid("Intl 2", CatControl, 0x88)
	for i, n := range []string{"LCtrl", "LShift", "LAlt", "Win", "RCtrl", "RShift", "RAlt", "RWin"} {
		add(Action{ID: "mod." + n, Name: n, Category: CatMods, Entry: flashmap.Entry{Type: flashmap.TypeMod, Code: byte(0xe0 + i)}})
	}
	for _, m := range []struct {
		id, name string
		hi, lo   byte
	}{{"volume-up", "Volume +", 0, 0xe9}, {"volume-down", "Volume −", 0, 0xea}, {"mute", "Mudo", 0, 0xe2},
		{"play-pause", "Play/Pause", 0, 0xcd}, {"next", "Próxima faixa", 0, 0xb5}, {"prev", "Faixa anterior", 0, 0xb6}} {
		add(Action{ID: "media." + m.id, Name: m.name, Category: CatMedia, Entry: flashmap.Entry{Type: 0x04, B2: m.hi, Code: m.lo}})
	}
	for i, n := range []string{"left", "right", "middle", "back", "forward"} {
		add(Action{ID: "mouse." + n, Name: map[string]string{"left": "Botão esquerdo", "right": "Botão direito", "middle": "Clique do meio", "back": "Botão lateral (voltar)", "forward": "Botão lateral (avançar)"}[n],
			Category: CatMouse, Entry: flashmap.Entry{Type: 0x07, Code: byte(i)}})
	}
	for _, l := range []struct {
		id, name string
		e        flashmap.Entry
	}{
		{"effect", "Trocar efeito", flashmap.Entry{Type: 0x0b, B2: 3}},
		{"brightness", "Brilho (cicla)", flashmap.Entry{Type: 0x0c, B2: 3}},
		{"speed", "Velocidade (cicla)", flashmap.Entry{Type: 0x0d, B2: 3}},
		{"color-picker", "Seletor de cor", flashmap.Entry{Type: 0x0e, Code: 0x07}},
		{"toggle", "LED liga/desliga", flashmap.Entry{Type: 0x0e, Code: 0x09}},
		{"full-white", "LED todo branco", flashmap.Entry{Type: 0x0e, Code: 0x13}},
	} {
		add(Action{ID: "led." + l.id, Name: l.name, Category: CatLED, Entry: l.e})
	}
	add(Action{ID: "sys.wasd-arrows", Name: "WASD ↔ setas", Category: CatSystem, Entry: flashmap.Entry{Type: 0x0e, Code: 0x00}})
	add(Action{ID: "sys.fn", Name: "FN", Category: CatSystem, Entry: flashmap.Entry{Type: 0x20}, Warn: true})
	add(Action{ID: "sys.reset", Name: "RESET", Category: CatSystem, Entry: flashmap.Entry{Type: 0x0e, Code: 0x05}, Warn: true})
}

// Catalog devolve as ações na ordem da UI (cópia).
func Catalog() []Action { return append([]Action(nil), catalog...) }

func ByID(id string) (Action, bool) { a, ok := byID[id]; return a, ok }

// Tabela nativa (tipo 02) do firmware -> ação equivalente (FORMATO.md, confirmada no hardware).
var native = map[byte]string{
	0x00: "key.1", 0x01: "key.2", 0x02: "key.3", 0x03: "key.4", 0x04: "key.5", 0x05: "key.6", 0x06: "key.7", 0x07: "key.8",
	0x08: "key.9", 0x09: "key.0", 0x0a: "key.-", 0x0b: "key.=", 0x0c: "key.Esc", 0x0d: "key.Tab", 0x0e: "key.W", 0x0f: "key.[",
	0x10: "key.]", 0x11: "key.A", 0x12: "key.S", 0x13: "key.D", 0x14: "key.;", 0x15: "key.'", 0x16: "key.M", 0x17: "key.,",
	0x18: "key..", 0x19: "key./", 0x1a: "mod.Win", 0x1b: "key.Left", 0x1c: "key.Space", 0x1d: "key.Caps",
}

// FromEntry lê um registro do KEY_MAP como ação. Registros fora do catálogo não viram ação (ok=false).
func FromEntry(e flashmap.Entry) (Action, bool) {
	if e.Type == flashmap.TypeNative && e.B1 == 0 && e.B2 == 0 {
		id, ok := native[e.Code]
		if !ok {
			return Action{}, false
		}
		return byID[id], true
	}
	a, ok := byEntry[e]
	return a, ok
}

// Natural é a ação que o rótulo de uma tecla da UI promete (Q -> key.Q, LShift -> mod.LShift).
// A UI marca como "modificada" a tecla cuja ação efetiva (lida do KeyMap) é outra.
func Natural(uiID string) (Action, bool) {
	for _, prefix := range []string{"key.", "mod."} {
		if a, ok := byID[prefix+uiID]; ok {
			return a, true
		}
	}
	if uiID == "Fn" {
		return byID["sys.fn"], true
	}
	return Action{}, false
}

// BrowserCodes traduz KeyboardEvent.code (navegador) em ID de ação. Escape não entra: ele cancela a
// seleção na UI; use a lista de ações para atribuí-lo.
func BrowserCodes() map[string]string {
	m := map[string]string{
		"Minus": "key.-", "Equal": "key.=", "BracketLeft": "key.[", "BracketRight": "key.]", "Backslash": "key.\\",
		"Semicolon": "key.;", "Quote": "key.'", "Backquote": "key.`", "Comma": "key.,", "Period": "key..", "Slash": "key./",
		"Enter": "key.Enter", "Backspace": "key.Backspace", "Space": "key.Space", "CapsLock": "key.Caps", "Tab": "key.Tab",
		"PrintScreen": "key.PrtSc", "ScrollLock": "key.ScrLk", "Pause": "key.Pause", "Insert": "key.Ins", "Home": "key.Home",
		"PageUp": "key.PgUp", "Delete": "key.Del", "End": "key.End", "PageDown": "key.PgDn",
		"ArrowRight": "key.Right", "ArrowLeft": "key.Left", "ArrowDown": "key.Down", "ArrowUp": "key.Up", "ContextMenu": "key.Menu",
		"NumLock": "key.NumLock", "NumpadDivide": "key.Num/", "NumpadMultiply": "key.Num*", "NumpadSubtract": "key.Num-",
		"NumpadAdd": "key.Num+", "NumpadEnter": "key.NumEnter", "NumpadDecimal": "key.Num.",
		"ShiftLeft": "mod.LShift", "ShiftRight": "mod.RShift", "ControlLeft": "mod.LCtrl", "ControlRight": "mod.RCtrl",
		"AltLeft": "mod.LAlt", "AltRight": "mod.RAlt", "MetaLeft": "mod.Win", "MetaRight": "mod.RWin",
	}
	for c := 'A'; c <= 'Z'; c++ {
		m["Key"+string(c)] = "key." + string(c)
	}
	for d := 0; d <= 9; d++ {
		m[fmt.Sprintf("Digit%d", d)] = fmt.Sprintf("key.%d", d)
		m[fmt.Sprintf("Numpad%d", d)] = fmt.Sprintf("key.Num%d", d)
	}
	for f := 1; f <= 12; f++ {
		m[fmt.Sprintf("F%d", f)] = fmt.Sprintf("key.F%d", f)
	}
	return m
}
