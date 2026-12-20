package profile

// Mode é um modo de LED da UI. Native = efeito nativo do teclado (byte 21 do RGB_EFFECT);
// !Native = "cor por tecla" (usa o RGB_COLOR). Os nomes vêm de firmware/FORMATO.md.
type Mode struct {
	Key      string `json:"key"`
	Label    string `json:"label"`
	Native   bool   `json:"native"`
	EffectID int    `json:"effectId"`
}

var modes = []Mode{
	{"static", "Estático (cor por tecla)", false, 0},
	{"breath", "Respiração", true, 0x02},
	{"wave", "Onda de arco-íris", true, 0x0b},
	{"rainbow", "Arco-íris rotativo", true, 0x06},
	{"reactive", "Reativo: acende a tecla", true, 0x0c},
	{"off", "Desligado", true, 0x00},
	{"rainbow-still", "Arco-íris parado", true, 0x01},
	{"color-shift", "Troca de cor gradual", true, 0x03},
	{"reactive-row", "Reativo: acende a linha", true, 0x04},
	{"rain", "Rain color", true, 0x05},
	{"reactive-wave", "Reativo: onda cobrindo o teclado", true, 0x07},
	{"fade-cycle", "Cores apagam, acendem e mudam", true, 0x08},
	{"reactive-inverse", "Reativo inverso", true, 0x09},
	{"snake", "Cobrinha linha a linha", true, 0x0a},
	{"zigzag", "Onda zigue-zague", true, 0x0d},
	{"pingpong", "Ping-pong esquerda-direita", true, 0x0e},
	{"rainbow-spin", "Arco-íris giratório", true, 0x0f},
	{"rainbow-down", "Arco-íris de cima para baixo", true, 0x10},
	{"pulse-out", "Arco-íris pulsante do meio", true, 0x11},
	{"bomb", "Bomb", true, 0x12},
	{"pingpong-two", "Ping-pong com 2 ondas", true, 0x13},
	{"reactive-cross", "Reativo em cruz", true, 0x14},
}

// ModeList devolve os modos na ordem da UI (cópia).
func ModeList() []Mode { return append([]Mode(nil), modes...) }

func ModeByKey(key string) (Mode, bool) {
	for _, m := range modes {
		if m.Key == key {
			return m, true
		}
	}
	return Mode{}, false
}
