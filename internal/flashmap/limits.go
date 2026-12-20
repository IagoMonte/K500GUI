package flashmap

import "fmt"

// Limitações: tudo o que não foi decifrado (ou não vale expor) e por isso o código recusa. É a lista única
// que as mensagens de erro citam; o texto completo, com as medições, está em firmware/FORMATO.md
// ("CATÁLOGO FINAL DO KEY_MAP"). Para liberar um tipo é preciso medir no teclado, entrar no catálogo
// (Entry.Validate) e sair daqui: o teste limits_test.go não deixa nenhum tipo sem dono.
var blockedTypes = map[byte]string{
	0x01: "solta tudo e manda relatório vendor; mexe no LED (camada D800, hipótese): não decifrado",
	0x03: "relatório vendor, só o software do fabricante usa",
	0x05: "ajuste interno de tempo (RAM), sem valor para o app",
	0x08: "ajuste interno de tempo (RAM), sem valor para o app",
	0x09: "ajuste interno de variáveis (RAM), sem valor para o app",
	0x0a: "ajuste interno de variáveis (RAM), sem valor para o app",
	0x0f: "sem efeito perceptível no teclado, não decifrado",
	0x11: "sem efeito perceptível no teclado, não decifrado",
	0x12: "sem efeito perceptível no teclado, não decifrado",
}

// Funções nativas (tipo 0e) fora do catálogo; 0x12 provavelmente limpa as cores.
const reasonNativeFn = "função nativa não decifrada (sem efeito perceptível ou arriscada; 0e 12 provavelmente limpa as cores)"

// BlockedReason diz por que o registro fica de fora do envio. Vazio quando o tipo é do catálogo
// (o registro ainda pode ser recusado por bytes auxiliares errados, o que é outro erro).
func BlockedReason(e Entry) string {
	if e.Type == 0x0e {
		switch e.Code {
		case 0x00, 0x05, 0x07, 0x09, 0x13:
			return ""
		}
		return reasonNativeFn
	}
	if r, ok := blockedTypes[e.Type]; ok {
		return r
	}
	if e.Type >= 0x13 && e.Type != 0x20 {
		return "tipo ignorado pelo firmware (>= 13, exceto FN)"
	}
	return ""
}

func (e Entry) refused() error {
	msg := fmt.Sprintf("registro %02x %02x %02x %02x fora do catálogo", e.Type, e.B1, e.B2, e.Code)
	if r := BlockedReason(e); r != "" {
		msg += ": " + r
	}
	return fmt.Errorf("%s", msg)
}
