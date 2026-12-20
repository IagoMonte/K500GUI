package actions

import (
	"testing"

	"github.com/IagoMonte/K500GUI/internal/flashmap"
)

// Intenção: o catálogo é a lista que a UI oferece e o que o builder grava na flash. Tudo que está
// nele tem de passar no validador de envio, senão a UI ofereceria uma ação que o guard recusa.
func TestCatalogoSoTemRegistrosQueOGuardAceita(t *testing.T) {
	for _, a := range Catalog() {
		if err := a.Entry.Validate(); err != nil {
			t.Errorf("%s (%s): %v", a.ID, a.Name, err)
		}
	}
}

func TestCatalogoIDsEnomesUnicosEcompletos(t *testing.T) {
	ids, names := map[string]bool{}, map[string]bool{}
	for _, a := range Catalog() {
		if a.ID == "" || a.Name == "" || a.Category == "" {
			t.Errorf("ação incompleta: %+v", a)
		}
		if ids[a.ID] {
			t.Errorf("ID repetido %q", a.ID)
		}
		if names[a.Category+"/"+a.Name] {
			t.Errorf("nome repetido em %s: %q", a.Category, a.Name)
		}
		ids[a.ID], names[a.Category+"/"+a.Name] = true, true
	}
}

// Intenção: cada ação do catálogo volta a si mesma ao ler o registro que ela grava (ida e volta).
func TestFromEntryIdaEVolta(t *testing.T) {
	for _, a := range Catalog() {
		got, ok := FromEntry(a.Entry)
		if !ok || got.ID != a.ID {
			t.Errorf("%s -> %v %v", a.ID, got.ID, ok)
		}
	}
}

// Intenção: o KEY_MAP de fábrica guarda várias teclas pela tabela NATIVA (tipo 02). Para a UI
// "W" é "W" não importa como o firmware a guarda: os 30 códigos nativos viram a mesma ação do HID.
func TestCodigosNativosViramAMesmaAcaoDoHID(t *testing.T) {
	want := map[byte]string{
		0x00: "key.1", 0x01: "key.2", 0x09: "key.0", 0x0a: "key.-", 0x0b: "key.=", 0x0c: "key.Esc", 0x0d: "key.Tab",
		0x0e: "key.W", 0x0f: "key.[", 0x10: "key.]", 0x11: "key.A", 0x12: "key.S", 0x13: "key.D", 0x14: "key.;",
		0x15: "key.'", 0x16: "key.M", 0x17: "key.,", 0x18: "key..", 0x19: "key./", 0x1a: "mod.Win", 0x1b: "key.Left",
		0x1c: "key.Space", 0x1d: "key.Caps",
	}
	for code, id := range want {
		a, ok := FromEntry(flashmap.Entry{Type: flashmap.TypeNative, Code: code})
		if !ok || a.ID != id {
			t.Errorf("nativo %02x = %v (%v), queria %s", code, a.ID, ok, id)
		}
	}
}

// Intenção: o KEY_MAP real de fábrica (Full) é lido inteiro: toda célula com registro conhecido
// é uma ação do catálogo, e só as vazias (00 00 00 00) ficam sem ação.
func TestFromEntryLeOFullInteiro(t *testing.T) {
	b := fullKeyMap(t)
	km, _ := flashmap.DecodeKeyMap(b)
	unknown := 0
	for c := 0; c < flashmap.Cols; c++ {
		for r := 0; r < flashmap.Rows; r++ {
			e := km.At(c, r)
			if e == (flashmap.Entry{}) {
				continue
			}
			if _, ok := FromEntry(e); !ok {
				unknown++
				t.Logf("célula (%d,%d) %02x%02x%02x%02x sem ação", c, r, e.Type, e.B1, e.B2, e.Code)
			}
		}
	}
	if unknown != 0 {
		t.Errorf("%d células do Full sem ação no catálogo", unknown)
	}
}

func TestFromEntryDesconhecidoNaoInventaAcao(t *testing.T) {
	for _, e := range []flashmap.Entry{{Type: 0x08, B2: 1}, {Type: 0x03, Code: 0xe9}, {Type: 0x01}, {Type: 0x0f, Code: 4}, {Type: 0x0e, Code: 0x12}} {
		if a, ok := FromEntry(e); ok {
			t.Errorf("%+v virou %s", e, a.ID)
		}
	}
}

// Intenção: RESET e FN mexem no teclado todo; a UI precisa avisar antes de atribuir (decisão do usuário).
func TestAcoesPerigosasMarcadas(t *testing.T) {
	for _, id := range []string{"sys.reset", "sys.fn"} {
		a, ok := ByID(id)
		if !ok || !a.Warn {
			t.Errorf("%s deveria existir com Warn", id)
		}
	}
	if a, _ := ByID("key.A"); a.Warn {
		t.Error("tecla comum não deveria avisar")
	}
}

// Intenção: o catálogo cobre tudo que foi confirmado no hardware (FORMATO.md) e nada do que foi descartado.
func TestCatalogoCobreOConfirmadoEExcluiODescartado(t *testing.T) {
	for _, id := range []string{
		"key.A", "key.Enter", "key.F12", "key.PrtSc", "key.Num5", "key.Up", "mod.LCtrl", "mod.RShift",
		"media.volume-up", "media.volume-down", "media.mute", "media.play-pause", "media.next",
		"mouse.left", "mouse.right", "mouse.middle", "mouse.back", "mouse.forward",
		"led.effect", "led.brightness", "led.speed", "led.color-picker", "led.toggle", "led.full-white",
		"sys.wasd-arrows", "sys.fn", "sys.reset",
	} {
		if _, ok := ByID(id); !ok {
			t.Errorf("faltou %s", id)
		}
	}
	for _, a := range Catalog() {
		switch a.Entry.Type {
		case 0x01, 0x03, 0x05, 0x08, 0x09, 0x0a, 0x0f, 0x10, 0x11, 0x12:
			t.Errorf("%s usa tipo %02x, fora do catálogo", a.ID, a.Entry.Type)
		}
	}
}

// Intenção: a "ação natural" de uma tecla da UI é o que o rótulo diz (Q -> key.Q, LShift -> mod.LShift).
// A UI marca como "modificada" a tecla cuja ação efetiva difere dela.
func TestNaturalDaTeclaDaUI(t *testing.T) {
	want := map[string]string{"Q": "key.Q", "7": "key.7", "Enter": "key.Enter", "Space": "key.Space", "Num7": "key.Num7",
		"LShift": "mod.LShift", "RAlt": "mod.RAlt", "Win": "mod.Win", "RCtrl": "mod.RCtrl", "Up": "key.Up", "F5": "key.F5", "Menu": "key.Menu"}
	for ui, id := range want {
		a, ok := Natural(ui)
		if !ok || a.ID != id {
			t.Errorf("%s = %v (%v), queria %s", ui, a.ID, ok, id)
		}
	}
	if _, ok := Natural("Fn"); !ok {
		t.Error("Fn deveria ter ação natural (sys.fn)")
	}
	if _, ok := Natural("Inexistente"); ok {
		t.Error("tecla inexistente não tem ação natural")
	}
}

// Intenção: o remap pelo teclado ("seleciono o W e aperto o Q") traduz o KeyboardEvent.code do navegador
// em ação do catálogo. Todo destino precisa existir, e Esc fica de fora (Esc cancela a seleção na UI).
func TestBrowserCodesApontamParaOCatalogo(t *testing.T) {
	m := BrowserCodes()
	for code, id := range m {
		if _, ok := ByID(id); !ok {
			t.Errorf("%s -> %s não existe no catálogo", code, id)
		}
	}
	if _, has := m["Escape"]; has {
		t.Error("Escape não pode remapear: cancela a seleção")
	}
	for c := 'A'; c <= 'Z'; c++ {
		if m["Key"+string(c)] != "key."+string(c) {
			t.Errorf("Key%c = %q", c, m["Key"+string(c)])
		}
	}
	for code, id := range map[string]string{"Digit0": "key.0", "Digit7": "key.7", "Minus": "key.-", "Semicolon": "key.;", "Quote": "key.'",
		"Backquote": "key.`", "Enter": "key.Enter", "Space": "key.Space", "CapsLock": "key.Caps", "Tab": "key.Tab",
		"ArrowUp": "key.Up", "ArrowLeft": "key.Left", "PageUp": "key.PgUp", "Delete": "key.Del", "F5": "key.F5", "F12": "key.F12",
		"Numpad5": "key.Num5", "NumpadEnter": "key.NumEnter", "ShiftLeft": "mod.LShift", "ShiftRight": "mod.RShift",
		"ControlLeft": "mod.LCtrl", "AltRight": "mod.RAlt", "MetaLeft": "mod.Win", "ContextMenu": "key.Menu"} {
		if m[code] != id {
			t.Errorf("%s = %q, queria %s", code, m[code], id)
		}
	}
}
