package flashmap

import (
	"bytes"
	"encoding/hex"
	"fmt"
)

// Validação de tudo que pode ser enviado ao teclado. Regra: na dúvida, recusar.
// Os cabeçalhos casam cmd + endereço de flash exatamente (FIRMWARE_MAPA.md §10); o firmware só
// grava em 0xB400..0xEFFF, mas dentro da faixa um endereço errado sobrescreveria outro perfil.

var (
	keyMapHeader = []byte{0x06, 0x04, 0xd4, 0x00, 0x40, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x29}
	effectFixed  = []byte{0x06, 0x03, 0xb6, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00}
	effectMagics = []int{14, 78, 137} // `5a a5` (blocos A, B e C do RGB_EFFECT)
	// effectBase: os 142 bytes iniciais do RGB_EFFECT do perfil Full (o resto do pacote é zero). Só o modo, o ID,
	// os nibbles dos pares e o primeiro byte dos pares (00 ou 07) podem diferir; o que ninguém decifrou não sai daqui.
	effectBase, _ = hex.DecodeString("0603b600000000000000000000005aa503030300000b2001000000005555010000000000ffff074407440744074407440744074407440744074407440744074407440744074407440744074407445aa50010074407440744074407440744074404040404040404040404000000000000000000000000000000000000000000000000000000000000005aa5030303")
)

func checkSize(b []byte, name string) error {
	if len(b) != PacketSize {
		return fmt.Errorf("%s tem %d bytes, esperava %d", name, len(b), PacketSize)
	}
	return nil
}

// Validate recusa registros fora do catálogo de envio (FORMATO.md, "CATÁLOGO FINAL DO KEY_MAP").
func (e Entry) Validate() error {
	bad := e.refused
	switch e.Type {
	case TypeHID: // tecla HID
		if e.B1 != 0 || e.B2 != 0 {
			return bad()
		}
	case TypeNative: // tabela nativa 00..1d (>= 1e cai em seta para cima)
		if e.B1 != 0 || e.B2 != 0 || e.Code > 0x1d {
			return bad()
		}
	case TypeMod: // modificador e0..e7
		if e.B1 != 0 || e.B2 != 0 || e.Code < 0xe0 || e.Code > 0xe7 {
			return bad()
		}
	case 0x04: // consumer: uso de 16 bits (b2:código), descritor vai até 0x02ff
		if e.B1 != 0 || e.B2 > 0x02 {
			return bad()
		}
	case 0x07: // botão do mouse 0..4
		if e.B1 != 0 || e.B2 != 0 || e.Code > 4 {
			return bad()
		}
	case 0x0b, 0x0c, 0x0d: // efeito, brilho, velocidade: só `tipo 00 03 00`
		if e.B1 != 0 || e.B2 != 3 || e.Code != 0 {
			return bad()
		}
	case 0x0e: // funções nativas confirmadas: WASD<->setas, RESET, cor, LED liga/desliga, full white
		if e.B1 != 0 || e.B2 != 0 {
			return bad()
		}
		switch e.Code {
		case 0x00, 0x05, 0x07, 0x09, 0x13:
		default:
			return bad()
		}
	case TypeMacro: // dispara o slot de macro: `10 00 01 NN`, NN 0..7 (confirmado nos slots 0..5)
		if e.B1 != 0 || e.B2 != 1 || e.Code >= MaxMacroSlots {
			return bad()
		}
	case 0x20: // FN
		if e.B1 != 0 || e.B2 != 0 || e.Code != 0 {
			return bad()
		}
	default:
		return bad()
	}
	return nil
}

func ValidateKeyMap(b []byte) error {
	if err := checkSize(b, "KEY_MAP"); err != nil {
		return err
	}
	if !bytes.Equal(b[:len(keyMapHeader)], keyMapHeader) {
		return fmt.Errorf("cabeçalho %x não é o de KEY_MAP (%x)", b[:len(keyMapHeader)], keyMapHeader)
	}
	km, err := DecodeKeyMap(b)
	if err != nil {
		return err
	}
	for col := 0; col < Cols; col++ {
		for row := 0; row < Rows; row++ {
			if err := km.At(col, row).Validate(); err != nil {
				return fmt.Errorf("tecla (coluna %d, linha %d): %w", col, row, err)
			}
		}
	}
	return nil
}

func ValidateColor(b []byte) error {
	if err := checkSize(b, "RGB_COLOR"); err != nil {
		return err
	}
	if !validColorHeader(b) {
		return fmt.Errorf("cabeçalho %x não é de RGB_COLOR", b[:5])
	}
	for i := 5; i < colorB; i++ {
		if b[i] != 0 {
			return fmt.Errorf("RGB_COLOR byte %d = %02x, esperava 00", i, b[i])
		}
	}
	return nil
}

// checkEffectBase recusa qualquer byte do RGB_EFFECT que não seja igual ao do perfil Full, salvo os livres.
func checkEffectBase(b []byte) error {
	free := map[int]bool{effectMode: true, effectID: true}
	for _, o := range pairOffsets() {
		if b[o] != 0x00 && b[o] != 0x07 {
			return fmt.Errorf("RGB_EFFECT byte %d = %02x: o par só vale 00 ou 07 (o resto não foi decifrado)", o, b[o])
		}
		free[o], free[o+1] = true, true // o+1: nibbles de velocidade e claridade (ValidateEffect confere que são iguais)
	}
	for i := range b {
		var want byte
		if i < len(effectBase) {
			want = effectBase[i]
		}
		if !free[i] && b[i] != want {
			return fmt.Errorf("RGB_EFFECT byte %d = %02x, esperava %02x: área não decifrada, não é enviada", i, b[i], want)
		}
	}
	return nil
}

func ValidateEffect(b []byte) error {
	if err := checkSize(b, "RGB_EFFECT"); err != nil {
		return err
	}
	if !bytes.Equal(b[:len(effectFixed)], effectFixed) {
		return fmt.Errorf("cabeçalho %x não é o de RGB_EFFECT (%x)", b[:len(effectFixed)], effectFixed)
	}
	for _, o := range effectMagics {
		if b[o] != 0x5a || b[o+1] != 0xa5 {
			return fmt.Errorf("RGB_EFFECT sem a marca 5a a5 no byte %d", o)
		}
	}
	if err := checkEffectBase(b); err != nil {
		return err
	}
	e, err := DecodeEffect(b)
	if err != nil {
		return err
	}
	if e.Mode() != ModeNative && e.Mode() != ModeKeyColor {
		return fmt.Errorf("modo %d inválido", e.Mode())
	}
	if e.ID() > maxEffectID {
		return fmt.Errorf("efeito %#x fora da tabela nativa", e.ID())
	}
	if _, err := e.Speed(); err != nil {
		return err
	}
	if _, err := e.Brightness(); err != nil {
		return err
	}
	return nil
}

// ValidateProfilePacket classifica pelo cabeçalho (cmd + endereço) e aplica o validador do tipo.
func ValidateProfilePacket(b []byte) (Kind, error) {
	if len(b) != PacketSize {
		return 0, fmt.Errorf("pacote de perfil tem %d bytes, esperava %d", len(b), PacketSize)
	}
	if b[0] != 0x06 {
		return 0, fmt.Errorf("byte 0 = %02x, pacote de perfil começa com 06", b[0])
	}
	type route struct {
		cmd, hi, lo byte
		kind        Kind
		validate    func([]byte) error
	}
	routes := []route{
		{0x04, 0xd4, 0x00, KindKeyMap, ValidateKeyMap},
		{0x08, 0xb8, 0x00, KindColor, ValidateColor},
		{0x09, 0xbc, 0x00, KindColor, ValidateColor},
		{0x03, 0xb6, 0x00, KindEffect, ValidateEffect},
		{0x05, 0xdc, 0x00, KindMacro, ValidateMacros},
	}
	for _, r := range routes {
		if b[1] == r.cmd && b[2] == r.hi && b[3] == r.lo {
			return r.kind, r.validate(b)
		}
	}
	return 0, fmt.Errorf("cabeçalho %02x %02x %02x%02x não é de nenhum pacote de perfil permitido", b[0], b[1], b[2], b[3])
}

// ValidateProfileSet exige o perfil completo: KEY_MAP, RGB_COLOR e RGB_EFFECT, nessa ordem.
func ValidateProfileSet(keyMap, color, effect []byte) error {
	for _, p := range []struct {
		name string
		b    []byte
		want Kind
	}{{"KEY_MAP", keyMap, KindKeyMap}, {"RGB_COLOR", color, KindColor}, {"RGB_EFFECT", effect, KindEffect}} {
		kind, err := ValidateProfilePacket(p.b)
		if err != nil {
			return fmt.Errorf("%s: %w", p.name, err)
		}
		if kind != p.want {
			return fmt.Errorf("%s: o pacote é %v", p.name, kind)
		}
	}
	return nil
}

// ValidateProfileSetWithMacros é o perfil com macro: MACROS, KEY_MAP, RGB_COLOR e RGB_EFFECT. A ordem é a
// da gravação: gravar a macro restaura o KEY_MAP de fábrica, então o KEY_MAP vai depois.
func ValidateProfileSetWithMacros(macro, keyMap, color, effect []byte) error {
	kind, err := ValidateProfilePacket(macro)
	if err != nil {
		return fmt.Errorf("MACROS: %w", err)
	}
	if kind != KindMacro {
		return fmt.Errorf("MACROS: o pacote é %v", kind)
	}
	return ValidateProfileSet(keyMap, color, effect)
}

// LiveFrameSize é o tamanho do Report ID 8: `08` + 3 bytes de cabeçalho + 378 de dados.
const LiveFrameSize = 382

// ValidateLiveFrame valida o quadro de LED ao vivo (RAM, ID 8).
func ValidateLiveFrame(b []byte) error {
	if len(b) != LiveFrameSize {
		return fmt.Errorf("quadro ao vivo tem %d bytes, esperava %d", len(b), LiveFrameSize)
	}
	if b[0] != 0x08 {
		return fmt.Errorf("byte 0 = %02x, quadro ao vivo começa com 08", b[0])
	}
	for _, i := range []int{1, 2, 3, 4, 5, 6} { // cabeçalho e a tripla (coluna 0, linha 0)
		if b[i] != 0 {
			return fmt.Errorf("quadro ao vivo byte %d = %02x, esperava 00 (a tripla (0,0) faz a coluna 13 piscar)", i, b[i])
		}
	}
	return nil
}
