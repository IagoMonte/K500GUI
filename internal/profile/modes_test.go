package profile

import "testing"

// Intenção: o teclado tem 21 efeitos nativos (IDs 00..14, FORMATO.md) e o modo "cor por tecla".
// Cada efeito aparece UMA vez na UI; nenhum ID fica de fora e nenhum ID inventado entra.
func TestModeListCobreTodosOsEfeitosNativos(t *testing.T) {
	seen := map[int]string{}
	keys := map[string]bool{}
	static := 0
	for _, m := range ModeList() {
		if m.Key == "" || m.Label == "" {
			t.Errorf("modo sem chave ou rótulo: %+v", m)
		}
		if keys[m.Key] {
			t.Errorf("chave repetida %q", m.Key)
		}
		keys[m.Key] = true
		if !m.Native {
			static++
			if m.Key != "static" {
				t.Errorf("modo não nativo inesperado %q", m.Key)
			}
			continue
		}
		if m.EffectID < 0 || m.EffectID > 0x14 {
			t.Errorf("%q com efeito %#x fora de 00..14", m.Key, m.EffectID)
		}
		if prev, dup := seen[m.EffectID]; dup {
			t.Errorf("efeito %#x repetido em %q e %q", m.EffectID, prev, m.Key)
		}
		seen[m.EffectID] = m.Key
	}
	if static != 1 {
		t.Errorf("esperava 1 modo estático, tem %d", static)
	}
	for id := 0; id <= 0x14; id++ {
		if _, ok := seen[id]; !ok {
			t.Errorf("efeito nativo %#x sem modo na UI", id)
		}
	}
}

// Intenção: os 5 nomes que o mockup já usa não podem mudar de efeito (perfis salvos e visual.md §4).
func TestModosDoMockupMantemOEfeito(t *testing.T) {
	want := map[string]struct {
		native bool
		id     int
	}{
		"static": {false, 0}, "off": {true, 0x00}, "breath": {true, 0x02},
		"rainbow": {true, 0x06}, "wave": {true, 0x0b}, "reactive": {true, 0x0c},
	}
	for key, w := range want {
		m, ok := ModeByKey(key)
		if !ok || m.Native != w.native || (w.native && m.EffectID != w.id) {
			t.Errorf("%s = %+v, queria native=%v id=%#x", key, m, w.native, w.id)
		}
	}
}

func TestValidateAceitaTodosOsModosEeRecusaOResto(t *testing.T) {
	for _, m := range ModeList() {
		s := Initial()
		s.Profiles[0].LED.Mode = m.Key
		if err := s.Validate(); err != nil {
			t.Errorf("modo %q recusado: %v", m.Key, err)
		}
	}
	for _, bad := range []string{"", "fx15", "disco", "0b", "WAVE"} {
		s := Initial()
		s.Profiles[0].LED.Mode = bad
		if s.Validate() == nil {
			t.Errorf("modo %q aceito", bad)
		}
	}
}
