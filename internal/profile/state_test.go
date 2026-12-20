package profile

import "testing"

func TestInitialStateIsValid(t *testing.T) {
	if err := Initial().Validate(); err != nil {
		t.Fatalf("o estado inicial (mockup) tem de ser aplicável: %v", err)
	}
}

// Brilho/velocidade viram nibbles no firmware: fora da faixa corrompe o byte do efeito.
func TestValidateRejectsOutOfRangeLED(t *testing.T) {
	cases := map[string]func(*State){
		"brilho 0":      func(s *State) { s.Profiles[0].LED.Bri = 0 },
		"brilho 5":      func(s *State) { s.Profiles[0].LED.Bri = 5 },
		"velocidade 5":  func(s *State) { s.Profiles[0].LED.Spd = 5 },
		"velocidade -1": func(s *State) { s.Profiles[0].LED.Spd = -1 },
		"modo inválido": func(s *State) { s.Profiles[0].LED.Mode = "disco" },
		"cor inválida":  func(s *State) { s.Profiles[0].LED.Color = "red" },
		"cor por tecla": func(s *State) { s.Profiles[1].LED.Keys["W"] = "#12" },
	}
	for name, mutate := range cases {
		s := Initial()
		mutate(&s)
		if s.Validate() == nil {
			t.Errorf("%s: deveria ser recusado", name)
		}
	}
}

// Brilho 4 e velocidade 0 são os extremos válidos.
func TestValidateAcceptsRangeEdges(t *testing.T) {
	s := Initial()
	s.Profiles[0].LED.Bri, s.Profiles[0].LED.Spd = 1, 0
	s.Profiles[1].LED.Bri, s.Profiles[1].LED.Spd = 4, 4
	if err := s.Validate(); err != nil {
		t.Fatal(err)
	}
}

// Vínculo para macro inexistente (ex.: macro excluída sem limpar binds) apertaria uma tecla sem ação.
func TestValidateRejectsDanglingBind(t *testing.T) {
	s := Initial()
	s.Profiles[0].Binds["Q"] = len(s.Macros)
	if s.Validate() == nil {
		t.Error("bind para macro inexistente deve ser recusado")
	}
}

func TestValidateRejectsUnknownSizeAndEmptyProfiles(t *testing.T) {
	s := Initial()
	s.Size = "42%"
	if s.Validate() == nil {
		t.Error("formato desconhecido deve ser recusado")
	}
	s = Initial()
	s.Profiles = nil
	if s.Validate() == nil {
		t.Error("sem perfis deve ser recusado")
	}
}

// Quem recebe uma cópia pode editá-la à vontade (é o "rascunho" não aplicado):
// isso nunca pode vazar para o estado já aplicado.
func TestCloneIsDeep(t *testing.T) {
	orig := Initial()
	c := orig.Clone()
	c.Profiles[1].LED.Keys["W"] = "#000000"
	c.Profiles[1].Binds["Z"] = 2
	c.Macros[0].Steps[0].Key = "X"
	c.Profiles[0].Name = "Outro"
	if orig.Profiles[1].LED.Keys["W"] == "#000000" || len(orig.Profiles[1].Binds) != 2 ||
		orig.Macros[0].Steps[0].Key == "X" || orig.Profiles[0].Name == "Outro" {
		t.Error("Clone compartilha memória com o original")
	}
}

// Intenção: o KeyMap do perfil só pode apontar para ações do catálogo, em teclas que existem no formato
// e têm célula no KEY_MAP; senão o Aplicar gravaria uma tecla chutada.
func TestValidateKeyMap(t *testing.T) {
	cases := map[string]struct {
		size string
		km   map[string]string
		ok   bool
	}{
		"remap válido":           {"60%", map[string]string{"W": "key.Q"}, true},
		"função de LED":          {"60%", map[string]string{"F": "led.toggle"}, true},
		"ação inexistente":       {"60%", map[string]string{"W": "key.Zzz"}, false},
		"tecla inexistente":      {"60%", map[string]string{"F5": "key.Q"}, false},
		"tecla sem célula (65%)": {"65%", map[string]string{"RAlt": "key.Q"}, false},
		"tecla do 100% no 60%":   {"60%", map[string]string{"Num7": "key.Q"}, false},
		"tecla do 100% no 100%":  {"100%", map[string]string{"Num7": "key.Q"}, true},
		"ação vazia":             {"60%", map[string]string{"W": ""}, false},
	}
	for name, c := range cases {
		s := Initial()
		s.Size = c.size
		s.Profiles[0].KeyMap = c.km
		err := s.Validate()
		if (err == nil) != c.ok {
			t.Errorf("%s: erro=%v, queria ok=%v", name, err, c.ok)
		}
	}
}

func TestCloneCopiaOKeyMap(t *testing.T) {
	s := Initial()
	s.Profiles[0].KeyMap = map[string]string{"W": "key.Q"}
	c := s.Clone()
	c.Profiles[0].KeyMap["W"] = "key.E"
	if s.Profiles[0].KeyMap["W"] != "key.Q" {
		t.Fatal("Clone compartilhou o KeyMap")
	}
}

func TestEstadoInicialTemKeyMapVazioNaoNulo(t *testing.T) {
	for _, p := range Initial().Profiles {
		if p.KeyMap == nil || len(p.KeyMap) != 0 {
			t.Errorf("%s: KeyMap deveria ser mapa vazio (JSON {}), é %v", p.Name, p.KeyMap)
		}
	}
}
