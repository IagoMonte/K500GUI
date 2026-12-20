package profile

import (
	"encoding/json"
	"strings"
	"testing"

	"github.com/IagoMonte/K500GUI/internal/flashmap"
)

func step(key string, wait int) MacroStep { return MacroStep{Key: key, Wait: wait} }
func up(key string, wait int) MacroStep   { return MacroStep{Key: key, Up: true, Wait: wait} }

// Intenção: o usuário pensa em milissegundos de verdade; o teclado toca 1,5x mais devagar que o número
// gravado (medido: 1000 -> 1495 ms). O Slot divide por 1,5 para o tempo que se ouve ser o que se digitou.
func TestSlotConverteMsReaisParaUnidadesDoTeclado(t *testing.T) {
	m := Macro{Name: "m", Cycles: 1, Steps: []MacroStep{step("key.A", 150), up("key.A", 1500)}}
	s, err := m.Slot()
	if err != nil {
		t.Fatal(err)
	}
	if s.Events[0].Delay != 100 || s.Events[1].Delay != 1000 {
		t.Errorf("atrasos %d e %d, queria 100 e 1000", s.Events[0].Delay, s.Events[1].Delay)
	}
}

func TestSlotMapeiaAsAcoesParaOsCodigosDoFormato(t *testing.T) {
	m := Macro{Name: "m", Cycles: 2, Steps: []MacroStep{
		step("key.A", 10), up("key.A", 10), step("mod.LCtrl", 10), up("mod.LCtrl", 10),
		step("mouse.left", 10), up("mouse.left", 10), step("mouse.right", 10), up("mouse.right", 10), step("mouse.middle", 10), up("mouse.middle", 10),
	}}
	s, err := m.Slot()
	if err != nil {
		t.Fatal(err)
	}
	var codes []byte
	for _, e := range s.Events {
		codes = append(codes, e.Code)
	}
	if want := []byte{0x04, 0x04, 0xe0, 0xe0, 0xf0, 0xf0, 0xf1, 0xf1, 0xf2, 0xf2}; string(codes) != string(want) {
		t.Errorf("códigos %x, queria %x", codes, want)
	}
	if s.Cycles != 2 || !s.Events[1].Release || s.Events[0].Release {
		t.Errorf("ciclos/soltar errados: %+v", s)
	}
	if _, err := flashmap.EncodeMacroSlot(s); err != nil {
		t.Errorf("o slot gerado não passa no codec: %v", err)
	}
}

// Intenção: só vira passo o que o teclado sabe tocar dentro de uma macro. Mídia, LED e botões laterais
// do mouse não foram vistos em macro; recusar é melhor que gravar um byte chutado.
func TestSlotRecusaAcoesQueNaoSaoDeMacro(t *testing.T) {
	for _, key := range []string{"media.mute", "led.toggle", "sys.fn", "sys.reset", "mouse.back", "mouse.forward", "key.Num,", "key.Intl 1", "nao.existe", ""} {
		m := Macro{Name: "m", Cycles: 1, Steps: []MacroStep{step(key, 5), up(key, 5)}}
		if _, err := m.Slot(); err == nil {
			t.Errorf("%q devia ser recusada", key)
		}
	}
}

func TestSlotRecusaTempoEPassosInvalidos(t *testing.T) {
	cases := map[string]Macro{
		"espera negativa":        {Cycles: 1, Steps: []MacroStep{step("key.A", -1), up("key.A", 0)}},
		"espera acima do limite": {Cycles: 1, Steps: []MacroStep{step("key.A", MaxMacroWaitMs+1), up("key.A", 0)}},
		"sem passos":             {Cycles: 1},
		"ciclos 0":               {Cycles: 0, Steps: []MacroStep{step("key.A", 0), up("key.A", 0)}},
		"ciclos 256":             {Cycles: 256, Steps: []MacroStep{step("key.A", 0), up("key.A", 0)}},
		"tecla presa":            {Cycles: 1, Steps: []MacroStep{step("key.A", 0)}},
	}
	for name, m := range cases {
		if _, err := m.Slot(); err == nil {
			t.Errorf("%s: devia recusar", name)
		}
	}
	if _, err := (Macro{Cycles: 1, Steps: []MacroStep{step("key.A", MaxMacroWaitMs), up("key.A", 0)}}).Slot(); err != nil {
		t.Errorf("o limite exato devia passar: %v", err)
	}
}

// Intenção: macro grande demais para o slot é erro do Validate, não um corte silencioso no teclado.
func TestValidateRecusaMacroQueNaoCabeNoSlot(t *testing.T) {
	var steps []MacroStep
	for i := 0; i < 40; i++ {
		steps = append(steps, step("key.A", 5), up("key.A", 5))
	}
	s := Initial()
	s.Macros = []Macro{{Name: "grande", Cycles: 1, Steps: steps}}
	s.Profiles[1].Binds = map[string]int{}
	err := s.Validate()
	if err == nil || !strings.Contains(err.Error(), "grande") {
		t.Fatalf("esperava erro citando a macro, veio %v", err)
	}
}

func TestValidateLimiteDeOitoMacros(t *testing.T) {
	s := Initial()
	s.Macros = nil
	for i := 0; i < 8; i++ {
		s.Macros = append(s.Macros, Macro{Name: "m", Cycles: 1})
	}
	s.Profiles[1].Binds = map[string]int{}
	if err := s.Validate(); err != nil {
		t.Fatalf("8 macros vazias devia valer: %v", err)
	}
	s.Macros = append(s.Macros, Macro{Name: "m", Cycles: 1})
	if s.Validate() == nil {
		t.Error("9 macros: o teclado só tem 8 slots")
	}
}

// Intenção: o app antigo gravava passos como texto de exemplo ("Ctrl ↓", "espera 50ms") que nunca foram
// tocáveis. Um state.json assim não pode derrubar a sessão inteira: a macro continua com o nome, sem passos.
func TestLeMacroAntigaComPassosEmTexto(t *testing.T) {
	var m Macro
	if err := json.Unmarshal([]byte(`{"name":"Copiar + Colar","steps":["Ctrl ↓","C","espera 50ms"]}`), &m); err != nil {
		t.Fatalf("macro antiga derrubou a leitura: %v", err)
	}
	if m.Name != "Copiar + Colar" || len(m.Steps) != 0 || m.Cycles != 1 {
		t.Errorf("%+v", m)
	}
	var n Macro
	if err := json.Unmarshal([]byte(`{"name":"x"}`), &n); err != nil || n.Steps == nil || n.Cycles != 1 {
		t.Errorf("macro sem passos: %+v %v (lista nula quebra a UI)", n, err)
	}
	var novo Macro
	if err := json.Unmarshal([]byte(`{"name":"n","cycles":3,"steps":[{"key":"key.A","wait":20},{"key":"key.A","up":true}]}`), &novo); err != nil ||
		novo.Cycles != 3 || len(novo.Steps) != 2 || !novo.Steps[1].Up || novo.Steps[0].Wait != 20 {
		t.Errorf("formato novo: %+v %v", novo, err)
	}
}

func TestInitialTemMacrosQueValem(t *testing.T) {
	s := Initial()
	if err := s.Validate(); err != nil {
		t.Fatal(err)
	}
	for _, m := range s.Macros {
		if _, err := m.Slot(); err != nil {
			t.Errorf("macro de exemplo %q: %v", m.Name, err)
		}
	}
}

// Intenção: o contador de bytes que a UI mostra ("42 de 124") é o mesmo que o codec gasta de verdade;
// se divergir, o usuário vê "cabe" e o Aplicar recusa.
func TestBytesBateComOCodec(t *testing.T) {
	m := Macro{Name: "m", Cycles: 1, Steps: []MacroStep{step("key.A", 10), up("key.A", 500), step("key.B", 0), up("key.B", 45000)}}
	s, err := m.Slot()
	if err != nil {
		t.Fatal(err)
	}
	raw, _ := flashmap.EncodeMacroSlot(s)
	end := len(raw)
	for end > 2 && raw[end-1] == 0 {
		end--
	}
	if got := m.Bytes(); got != end-2 {
		t.Errorf("Bytes() = %d, o codec usou %d", got, end-2)
	}
	if MaxMacroBytes != flashmap.MacroEventBytes {
		t.Errorf("limite %d != %d do codec", MaxMacroBytes, flashmap.MacroEventBytes)
	}
}

// Intenção: só aparece na lista de teclas da macro o que o Slot aceita; senão o editor ofereceria um passo
// que o Aplicar depois recusa.
func TestMacroKeysSoTemOQueOSlotAceita(t *testing.T) {
	keys := MacroKeys()
	if len(keys) < 80 {
		t.Fatalf("só %d teclas", len(keys))
	}
	have := map[string]bool{}
	for _, a := range keys {
		have[a.ID] = true
		m := Macro{Name: "m", Cycles: 1, Steps: []MacroStep{step(a.ID, 0), up(a.ID, 0)}}
		if _, err := m.Slot(); err != nil {
			t.Errorf("%s está na lista mas o Slot recusa: %v", a.ID, err)
		}
	}
	for _, id := range []string{"key.A", "mod.LCtrl", "mouse.left", "mouse.middle"} {
		if !have[id] {
			t.Errorf("%s devia estar na lista", id)
		}
	}
	for _, id := range []string{"media.mute", "led.toggle", "sys.fn", "mouse.back"} {
		if have[id] {
			t.Errorf("%s não é passo de macro", id)
		}
	}
}
