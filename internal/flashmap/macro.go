package flashmap

import (
	"bytes"
	"fmt"
)

// Macros: bloco de flash DC00, comando 05, 8 slots de 128 bytes (firmware/FORMATO.md, "Macros").
// Cada slot: `modo ciclos` + eventos `[b0][b1]` + zeros. b0: bit 7 = soltar, 7 bits baixos = atraso
// depois do evento; b1 = HID (04..70, e0..e7) ou f0/f1/f2 = botão esquerdo/direito/meio do mouse.
// Atraso longo = bloco `00 03 HH LL` logo depois do evento (soma 100 x HHLL).

const (
	MacroSlotSize = 128
	MaxMacroSlots = 8
	// MaxMacroDelay é o maior atraso por evento, nas unidades do formato (o teclado toca 1,5x mais devagar
	// que esse número em ms). Só 30000 foi visto no app original; 60000 é a nossa folga.
	MaxMacroDelay = 60000

	MacroEventBytes = 124 // eventos + blocos de atraso; sobram 2 zeros de terminador no fim do slot
	macroMinDelay   = 3   // o app grava 1 ms como 3
	macroMaxBlock   = MaxMacroDelay / 100
)

// TypeMacro é o tipo do registro do KEY_MAP que dispara um slot: `10 00 01 NN`.
const TypeMacro byte = 0x10

var macroHeader = []byte{0x06, 0x05, 0xdc, 0x00, 0x40, 0x00, 0x00, 0x00}

// MacroEvent é um evento de tecla ou botão. Delay vem depois dele, em unidades do formato.
type MacroEvent struct {
	Code    byte
	Release bool
	Delay   int
}

// MacroSlot é uma macro: Cycles repetições (1..255) dos eventos. O valor zero é o slot vazio.
type MacroSlot struct {
	Cycles int
	Events []MacroEvent
}

func validMacroCode(c byte) bool {
	return (c >= 0x04 && c <= 0x70) || (c >= 0xe0 && c <= 0xe7) || (c >= 0xf0 && c <= 0xf2)
}

// checkBalance exige pares: soltar só o que foi apertado e nada preso no fim. Uma tecla presa no
// fim da macro ficaria apertada no PC.
func checkBalance(ev []MacroEvent) error {
	down := map[byte]bool{}
	for i, e := range ev {
		switch {
		case !e.Release && down[e.Code]:
			return fmt.Errorf("evento %d: %#02x apertado duas vezes sem soltar", i+1, e.Code)
		case e.Release && !down[e.Code]:
			return fmt.Errorf("evento %d: %#02x solto sem ter sido apertado", i+1, e.Code)
		}
		down[e.Code] = !e.Release
	}
	for c, d := range down {
		if d {
			return fmt.Errorf("%#02x fica apertado no fim da macro", c)
		}
	}
	return nil
}

// EncodeMacroSlot devolve os 128 bytes do slot. Atrasos abaixo de 3 viram 3 (mínimo do app original).
func EncodeMacroSlot(s MacroSlot) ([]byte, error) {
	if s.Cycles < 1 || s.Cycles > 255 {
		return nil, fmt.Errorf("ciclos %d fora de 1..255", s.Cycles)
	}
	if len(s.Events) == 0 {
		return nil, fmt.Errorf("macro sem eventos")
	}
	if err := checkBalance(s.Events); err != nil {
		return nil, err
	}
	var body []byte
	for i, e := range s.Events {
		if !validMacroCode(e.Code) {
			return nil, fmt.Errorf("evento %d: código %#02x não é tecla nem botão válido", i+1, e.Code)
		}
		if e.Delay < 0 || e.Delay > MaxMacroDelay {
			return nil, fmt.Errorf("evento %d: atraso %d fora de 0..%d", i+1, e.Delay, MaxMacroDelay)
		}
		rem, n := e.Delay%100, e.Delay/100
		if rem < macroMinDelay {
			rem = macroMinDelay
		}
		b0 := byte(rem)
		if e.Release {
			b0 |= 0x80
		}
		body = append(body, b0, e.Code)
		if n > 0 {
			body = append(body, 0x00, 0x03, byte(n>>8), byte(n))
		}
	}
	if len(body) > MacroEventBytes {
		return nil, fmt.Errorf("macro ocupa %d bytes, o slot guarda %d", len(body), MacroEventBytes)
	}
	out := make([]byte, MacroSlotSize)
	out[1] = byte(s.Cycles)
	copy(out[2:], body)
	return out, nil
}

// DecodeMacroSlot lê um slot com a mesma rigidez do codificador: o que ele não geraria é erro.
func DecodeMacroSlot(b []byte) (MacroSlot, error) {
	if len(b) != MacroSlotSize {
		return MacroSlot{}, fmt.Errorf("slot tem %d bytes, esperava %d", len(b), MacroSlotSize)
	}
	if b[0] != 0 {
		return MacroSlot{}, fmt.Errorf("modo %02x: só o modo 00 (N ciclos) é permitido; o 01 repete sem parar", b[0])
	}
	if b[1] == 0 {
		return MacroSlot{}, fmt.Errorf("0 ciclos")
	}
	s := MacroSlot{Cycles: int(b[1])}
	data := b[2 : 2+MacroEventBytes]
	if !bytes.Equal(b[2+MacroEventBytes:], make([]byte, MacroSlotSize-2-MacroEventBytes)) {
		return MacroSlot{}, fmt.Errorf("slot sem terminador: os 2 últimos bytes não são zero")
	}
	i := 0
	for i < len(data) {
		if data[i] == 0 && data[i+1] == 0 {
			if !bytes.Equal(data[i:], make([]byte, len(data)-i)) {
				return MacroSlot{}, fmt.Errorf("bytes soltos depois do fim da macro (offset %d)", i+2)
			}
			break
		}
		b0, code := data[i], data[i+1]
		delay := int(b0 & 0x7f)
		if delay < macroMinDelay {
			return MacroSlot{}, fmt.Errorf("offset %d: atraso %d abaixo do mínimo %d", i+2, delay, macroMinDelay)
		}
		if !validMacroCode(code) {
			return MacroSlot{}, fmt.Errorf("offset %d: código %#02x inválido", i+2, code)
		}
		i += 2
		if i+1 < len(data) && data[i] == 0 && data[i+1] == 0x03 {
			if i+4 > len(data) {
				return MacroSlot{}, fmt.Errorf("offset %d: bloco de atraso cortado", i+2)
			}
			n := int(data[i+2])<<8 | int(data[i+3])
			if n < 1 || n > macroMaxBlock {
				return MacroSlot{}, fmt.Errorf("offset %d: bloco de atraso %d fora de 1..%d", i+2, n, macroMaxBlock)
			}
			delay += 100 * n
			i += 4
		}
		s.Events = append(s.Events, MacroEvent{Code: code, Release: b0&0x80 != 0, Delay: delay})
	}
	if len(s.Events) == 0 {
		return MacroSlot{}, fmt.Errorf("macro sem eventos")
	}
	if err := checkBalance(s.Events); err != nil {
		return MacroSlot{}, err
	}
	return s, nil
}

// EncodeMacros monta o pacote de 1032 bytes. O slot N fica em 8+128N; o valor zero (MacroSlot{}) deixa o
// slot vazio sem deslocar os outros, porque o vínculo da tecla guarda o número do slot.
func EncodeMacros(slots []MacroSlot) ([]byte, error) {
	if len(slots) > MaxMacroSlots {
		return nil, fmt.Errorf("%d macros, o pacote tem %d slots", len(slots), MaxMacroSlots)
	}
	pkt := make([]byte, PacketSize)
	copy(pkt, macroHeader)
	used := 0
	for i, s := range slots {
		if s.Cycles == 0 && len(s.Events) == 0 {
			continue
		}
		raw, err := EncodeMacroSlot(s)
		if err != nil {
			return nil, fmt.Errorf("macro %d: %w", i+1, err)
		}
		copy(pkt[len(macroHeader)+i*MacroSlotSize:], raw)
		used++
	}
	if used == 0 {
		return nil, fmt.Errorf("nenhuma macro para gravar")
	}
	return pkt, nil
}

// DecodeMacros lê o pacote. Slot zerado vira MacroSlot{}; os vazios do fim não aparecem.
func DecodeMacros(pkt []byte) ([]MacroSlot, error) {
	if err := checkSize(pkt, "macros"); err != nil {
		return nil, err
	}
	if !bytes.Equal(pkt[:len(macroHeader)], macroHeader) {
		return nil, fmt.Errorf("cabeçalho %x não é o de macros (%x)", pkt[:len(macroHeader)], macroHeader)
	}
	var out []MacroSlot
	for i := 0; i < MaxMacroSlots; i++ {
		raw := pkt[len(macroHeader)+i*MacroSlotSize : len(macroHeader)+(i+1)*MacroSlotSize]
		if bytes.Equal(raw, make([]byte, MacroSlotSize)) {
			out = append(out, MacroSlot{})
			continue
		}
		s, err := DecodeMacroSlot(raw)
		if err != nil {
			return nil, fmt.Errorf("macro %d: %w", i+1, err)
		}
		out = append(out, s)
	}
	for len(out) > 0 && out[len(out)-1].Cycles == 0 {
		out = out[:len(out)-1]
	}
	if len(out) == 0 {
		return nil, fmt.Errorf("nenhuma macro no pacote")
	}
	return out, nil
}

// ValidateMacros é o validador do pacote de macros para o guard.
func ValidateMacros(b []byte) error {
	_, err := DecodeMacros(b)
	return err
}
