package profile

import (
	"encoding/json"
	"fmt"
	"strings"

	"github.com/IagoMonte/K500GUI/internal/actions"
	"github.com/IagoMonte/K500GUI/internal/flashmap"
)

// MaxMacros é o número de slots de macro do teclado.
const MaxMacros = flashmap.MaxMacroSlots

// MaxMacroWaitMs é a maior espera depois de um evento, em ms reais (45 s = 30000 unidades do teclado, o
// maior atraso visto no app original).
const MaxMacroWaitMs = 45000

// MaxMacroBytes é o que cabe de eventos num slot (o resto é cabeçalho e terminador).
const MaxMacroBytes = flashmap.MacroEventBytes

// MacroStep é um evento da macro: apertar ou soltar uma tecla ou botão, e esperar Wait ms depois dele.
// Key é um ID do catálogo de ações (key.A, mod.LCtrl, mouse.left).
type MacroStep struct {
	Key  string `json:"key"`
	Up   bool   `json:"up,omitempty"`
	Wait int    `json:"wait,omitempty"` // ms reais
}

// Macro é uma sequência de eventos repetida Cycles vezes (1..255). O nome só existe no app.
type Macro struct {
	Name   string      `json:"name"`
	Cycles int         `json:"cycles"`
	Steps  []MacroStep `json:"steps"`
}

// UnmarshalJSON lê o formato atual e tolera o antigo: os passos em texto ("Ctrl ↓", "espera 50ms") eram
// só exemplo, nunca tocáveis. Perder a sessão inteira por causa deles seria pior que esvaziar a macro.
func (m *Macro) UnmarshalJSON(b []byte) error {
	var raw struct {
		Name   string            `json:"name"`
		Cycles int               `json:"cycles"`
		Steps  []json.RawMessage `json:"steps"`
	}
	if err := json.Unmarshal(b, &raw); err != nil {
		return err
	}
	*m = Macro{Name: raw.Name, Cycles: raw.Cycles, Steps: []MacroStep{}}
	if m.Cycles == 0 {
		m.Cycles = 1
	}
	for _, r := range raw.Steps {
		if strings.HasPrefix(strings.TrimSpace(string(r)), `"`) {
			m.Steps = []MacroStep{}
			return nil
		}
		var s MacroStep
		if err := json.Unmarshal(r, &s); err != nil {
			return err
		}
		m.Steps = append(m.Steps, s)
	}
	return nil
}

// macroCode traduz uma ação do catálogo no código de evento do slot. Só entra o que o teclado toca em
// macro: teclas HID, modificadores e os 3 botões do mouse que o app original grava.
func macroCode(id string) (byte, error) {
	a, ok := actions.ByID(id)
	if !ok {
		return 0, fmt.Errorf("ação desconhecida %q", id)
	}
	switch a.Entry.Type {
	case flashmap.TypeHID, flashmap.TypeMod:
		return a.Entry.Code, nil
	case 0x07: // botão do mouse: índice 0..2 -> f0..f2
		if a.Entry.Code <= 2 {
			return 0xf0 + a.Entry.Code, nil
		}
	}
	return 0, fmt.Errorf("%q não pode ser passo de macro", id)
}

// msToTicks: o teclado toca 1,5x mais devagar que o número gravado (medido em 2026-12-15), então o tempo
// real vira ms/1,5, arredondado.
func msToTicks(ms int) int { return (ms*2 + 1) / 3 }

// Slot gera o slot do codec. Erra com o motivo se a macro não puder ser gravada.
func (m Macro) Slot() (flashmap.MacroSlot, error) {
	if len(m.Steps) == 0 {
		return flashmap.MacroSlot{}, fmt.Errorf("macro sem passos")
	}
	s := flashmap.MacroSlot{Cycles: m.Cycles}
	for i, st := range m.Steps {
		code, err := macroCode(st.Key)
		if err != nil {
			return flashmap.MacroSlot{}, fmt.Errorf("passo %d: %w", i+1, err)
		}
		if st.Wait < 0 || st.Wait > MaxMacroWaitMs {
			return flashmap.MacroSlot{}, fmt.Errorf("passo %d: espera %d ms fora de 0..%d", i+1, st.Wait, MaxMacroWaitMs)
		}
		s.Events = append(s.Events, flashmap.MacroEvent{Code: code, Release: st.Up, Delay: msToTicks(st.Wait)})
	}
	if _, err := flashmap.EncodeMacroSlot(s); err != nil {
		return flashmap.MacroSlot{}, err
	}
	return s, nil
}

func validateMacros(ms []Macro) error {
	if len(ms) > MaxMacros {
		return fmt.Errorf("%d macros: o teclado só tem %d slots", len(ms), MaxMacros)
	}
	for _, m := range ms {
		if m.Cycles < 1 || m.Cycles > 255 {
			return fmt.Errorf("macro %q: ciclos %d fora de 1..255", m.Name, m.Cycles)
		}
		if len(m.Steps) == 0 {
			continue // macro nova, ainda vazia: só não pode ser vinculada
		}
		if _, err := m.Slot(); err != nil {
			return fmt.Errorf("macro %q: %w", m.Name, err)
		}
	}
	return nil
}

// Bytes é o espaço que os passos ocupam no slot (2 por evento, mais 4 por espera de 100 unidades ou mais).
// Conta mesmo que a macro seja inválida, para a UI mostrar quanto passou do limite.
func (m Macro) Bytes() int {
	n := 0
	for _, st := range m.Steps {
		n += 2
		if msToTicks(st.Wait) >= 100 {
			n += 4
		}
	}
	return n
}

// MacroKeys devolve as ações que podem ser passo de macro, na ordem do catálogo.
func MacroKeys() []actions.Action {
	var out []actions.Action
	for _, a := range actions.Catalog() {
		m := Macro{Cycles: 1, Steps: []MacroStep{{Key: a.ID}, {Key: a.ID, Up: true}}}
		if _, err := m.Slot(); err == nil {
			out = append(out, a)
		}
	}
	return out
}
