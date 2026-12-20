// Package profile é o modelo de dados de visual.md §6: perfis, LED, macros e vínculos.
package profile

import (
	"errors"
	"fmt"
	"maps"
	"regexp"
	"slices"

	"github.com/IagoMonte/K500GUI/internal/actions"
	"github.com/IagoMonte/K500GUI/internal/keyboard"
)

type LED struct {
	Mode  string            `json:"mode"`
	Color string            `json:"color"` // cor global
	Bri   int               `json:"bri"`   // 1..4
	Spd   int               `json:"spd"`   // 0..4
	Keys  map[string]string `json:"keys"`  // cor por tecla: sobrepõe a global
}

type Profile struct {
	Name  string         `json:"name"`
	LED   LED            `json:"led"`
	Binds map[string]int `json:"binds"` // tecla -> índice da macro

	// KeyMap: tecla da UI -> ID de ação do catálogo (internal/actions). Só as teclas que diferem
	// da base; vazio = teclado como a base.
	KeyMap map[string]string `json:"keyMap"`
}

type State struct {
	Size     string    `json:"size"`
	Profiles []Profile `json:"profiles"`
	Macros   []Macro   `json:"macros"`
}

var hexColor = regexp.MustCompile(`^#[0-9a-fA-F]{6}$`)

// Initial é o estado de exemplo do mockup.html (perfis Perfil 1 / Jogos / Trabalho).
func Initial() State {
	newProfile := func(name, color string) Profile {
		return Profile{Name: name, LED: LED{Mode: "static", Color: color, Bri: 3, Spd: 2, Keys: map[string]string{}}, Binds: map[string]int{}, KeyMap: map[string]string{}}
	}
	jogos := newProfile("Jogos", "#0a84ff")
	jogos.Binds = map[string]int{"F5": 0, "Q": 1}
	jogos.LED.Keys = map[string]string{"W": "#ff3b30", "A": "#ff3b30", "S": "#ff3b30", "D": "#ff3b30"}
	return State{
		Size:     "60%",
		Profiles: []Profile{newProfile("Perfil 1", "#ff3b30"), jogos, newProfile("Trabalho", "#ffffff")},
		Macros: []Macro{
			{Name: "Copiar + Colar", Cycles: 1, Steps: []MacroStep{
				{Key: "mod.LCtrl"}, {Key: "key.C", Wait: 50}, {Key: "key.C", Up: true}, {Key: "mod.LCtrl", Up: true, Wait: 50},
				{Key: "mod.LCtrl"}, {Key: "key.V", Wait: 50}, {Key: "key.V", Up: true}, {Key: "mod.LCtrl", Up: true}}},
			{Name: "Combo Q-W-E", Cycles: 1, Steps: []MacroStep{
				{Key: "key.Q", Wait: 30}, {Key: "key.Q", Up: true, Wait: 30}, {Key: "key.W", Wait: 30}, {Key: "key.W", Up: true, Wait: 30},
				{Key: "key.E", Wait: 30}, {Key: "key.E", Up: true}}},
			{Name: "Enter duplo", Cycles: 2, Steps: []MacroStep{{Key: "key.Enter", Wait: 50}, {Key: "key.Enter", Up: true, Wait: 50}}},
		},
	}
}

// ErrUnknownAction: a ação não está no catálogo (internal/actions), isto é, é área não decifrada do KEY_MAP.
var ErrUnknownAction = errors.New("ação desconhecida")

// Validate recusa estados que nunca devem chegar ao teclado: um valor fora da faixa
// seria gravado no firmware como byte inválido (brilho/velocidade são nibbles).
func (s State) Validate() error {
	if keyboard.For(s.Size) == nil {
		return fmt.Errorf("formato desconhecido %q", s.Size)
	}
	if len(s.Profiles) == 0 {
		return fmt.Errorf("é preciso ao menos um perfil")
	}
	if err := validateMacros(s.Macros); err != nil {
		return err
	}
	for _, p := range s.Profiles {
		if err := p.validate(len(s.Macros), s.Size); err != nil {
			return fmt.Errorf("perfil %q: %w", p.Name, err)
		}
	}
	return nil
}

func (p Profile) validate(macros int, size string) error {
	if p.Name == "" {
		return fmt.Errorf("nome vazio")
	}
	if _, ok := ModeByKey(p.LED.Mode); !ok {
		return fmt.Errorf("modo de LED inválido %q", p.LED.Mode)
	}
	if p.LED.Bri < 1 || p.LED.Bri > 4 {
		return fmt.Errorf("brilho %d fora de 1..4", p.LED.Bri)
	}
	if p.LED.Spd < 0 || p.LED.Spd > 4 {
		return fmt.Errorf("velocidade %d fora de 0..4", p.LED.Spd)
	}
	if !hexColor.MatchString(p.LED.Color) {
		return fmt.Errorf("cor global inválida %q", p.LED.Color)
	}
	for key, c := range p.LED.Keys {
		if !hexColor.MatchString(c) {
			return fmt.Errorf("cor inválida %q na tecla %s", c, key)
		}
	}
	for key, id := range p.KeyMap {
		if _, ok := keyboard.MatrixCell(size, key); !ok {
			return fmt.Errorf("tecla %s não é editável no formato %s", key, size)
		}
		if _, ok := actions.ByID(id); !ok {
			return fmt.Errorf("tecla %s com %w %q", key, ErrUnknownAction, id)
		}
	}
	for key, m := range p.Binds {
		if m < 0 || m >= macros {
			return fmt.Errorf("tecla %s aponta para macro %d inexistente", key, m)
		}
	}
	return nil
}

// Clone faz cópia profunda (slices e maps incluídos).
func (s State) Clone() State {
	c := State{Size: s.Size, Profiles: make([]Profile, len(s.Profiles)), Macros: make([]Macro, len(s.Macros))}
	for i, p := range s.Profiles {
		p.LED.Keys = maps.Clone(p.LED.Keys)
		p.Binds = maps.Clone(p.Binds)
		p.KeyMap = maps.Clone(p.KeyMap)
		c.Profiles[i] = p
	}
	for i, m := range s.Macros {
		m.Steps = slices.Clone(m.Steps)
		c.Macros[i] = m
	}
	return c
}
