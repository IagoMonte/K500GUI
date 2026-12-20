package flashmap

import "testing"

// Intenção: nenhum tipo de registro do KEY_MAP pode ficar sem dono. Ou o catálogo o aceita, ou ele está na
// tabela de limitações com o motivo (e é essa tabela que as mensagens de erro e a documentação citam).
// Um tipo novo no validador sem entrada aqui, ou um bloqueio sem motivo, derruba este teste.
func TestTodoTipoDeRegistroEPermitidoOuTemMotivoDeBloqueio(t *testing.T) {
	for typ := 0; typ < 256; typ++ {
		accepted := false
		for _, b1 := range []byte{0, 1, 2, 3} {
			for _, b2 := range []byte{0, 1, 2, 3} {
				for code := 0; code < 256 && !accepted; code++ {
					accepted = Entry{byte(typ), b1, b2, byte(code)}.Validate() == nil
				}
			}
		}
		reason := BlockedReason(Entry{Type: byte(typ), Code: 0x01})
		if accepted && typ != 0x0e && reason != "" {
			t.Errorf("tipo %02x é aceito mas aparece como bloqueado: %s", typ, reason)
		}
		if !accepted && reason == "" {
			t.Errorf("tipo %02x é recusado sem motivo na tabela de limitações", typ)
		}
	}
}

func TestFuncoesNativasNaoDecifradasTemMotivo(t *testing.T) {
	for _, code := range []byte{0x01, 0x02, 0x04, 0x08, 0x0a, 0x0b, 0x0c, 0x0d, 0x0e, 0x0f, 0x10, 0x11, 0x12, 0x14, 0xff} {
		e := Entry{Type: 0x0e, Code: code}
		if e.Validate() == nil {
			t.Errorf("0e %02x foi aceito", code)
		}
		if BlockedReason(e) == "" {
			t.Errorf("0e %02x é recusado sem motivo", code)
		}
	}
	for _, code := range []byte{0x00, 0x05, 0x07, 0x09, 0x13} {
		if r := BlockedReason(Entry{Type: 0x0e, Code: code}); r != "" {
			t.Errorf("0e %02x é do catálogo mas aparece como bloqueado: %s", code, r)
		}
	}
}

func TestMensagemDeRecusaDizOMotivo(t *testing.T) {
	err := Entry{Type: 0x03, B1: 0, B2: 0xb2, Code: 0xcc}.Validate()
	if err == nil || !contains(err.Error(), "vendor") {
		t.Errorf("a recusa do tipo 03 não diz o motivo: %v", err)
	}
}

func contains(s, sub string) bool {
	for i := 0; i+len(sub) <= len(s); i++ {
		if s[i:i+len(sub)] == sub {
			return true
		}
	}
	return false
}
