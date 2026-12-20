package flashmap

import "fmt"

// Modo do RGB_EFFECT (byte 20): 0 = efeito nativo do byte 21, 1 = cor por tecla do RGB_COLOR.
const (
	ModeNative   = 0
	ModeKeyColor = 1
)

const (
	effectMode  = 20
	effectID    = 21
	maxEffectID = 0x14 // tabela nativa 00..14 (FORMATO.md)
)

// Os 27 pares `07 44`: 20 a partir do byte 38 e 7 a partir do byte 82, passo 2.
// O segundo byte do par: nibble alto = velocidade, baixo = claridade.
func pairOffsets() []int {
	var o []int
	for i := 0; i < 20; i++ {
		o = append(o, 38+2*i)
	}
	for i := 0; i < 7; i++ {
		o = append(o, 82+2*i)
	}
	return o
}

var effectHeader = [3]byte{0x06, 0x03, 0xb6} // o endereço de flash é b600: nunca aceitar outro

// Effect guarda o pacote RGB_EFFECT inteiro; só o que o app entende é editado.
type Effect struct{ raw [PacketSize]byte }

func DecodeEffect(b []byte) (*Effect, error) {
	if len(b) != PacketSize {
		return nil, fmt.Errorf("RGB_EFFECT tem %d bytes, esperava %d", len(b), PacketSize)
	}
	if [3]byte(b[:3]) != effectHeader {
		return nil, fmt.Errorf("cabeçalho %x não é de RGB_EFFECT (%x)", b[:3], effectHeader[:])
	}
	e := &Effect{}
	copy(e.raw[:], b)
	return e, nil
}

func (e *Effect) Encode() []byte { return append([]byte(nil), e.raw[:]...) }

func (e *Effect) Mode() int { return int(e.raw[effectMode]) }
func (e *Effect) ID() int   { return int(e.raw[effectID]) }

func (e *Effect) SetMode(m int) error {
	if m != ModeNative && m != ModeKeyColor {
		return fmt.Errorf("modo %d inválido (0 nativo, 1 cor por tecla)", m)
	}
	e.raw[effectMode] = byte(m)
	return nil
}

func (e *Effect) SetID(id int) error {
	if id < 0 || id > maxEffectID {
		return fmt.Errorf("efeito %#x fora da tabela nativa 00..%02x", id, maxEffectID)
	}
	e.raw[effectID] = byte(id)
	return nil
}

// nibble lê o nibble de todos os pares e falha se divergirem.
func (e *Effect) nibble(shift uint, name string) (int, error) {
	offs := pairOffsets()
	v := e.raw[offs[0]+1] >> shift & 0xf
	for _, o := range offs[1:] {
		if e.raw[o+1]>>shift&0xf != v {
			return 0, fmt.Errorf("%s diverge entre os pares (byte %d)", name, o+1)
		}
	}
	return int(v), nil
}

func (e *Effect) setNibble(shift uint, v int, name string) error {
	if v < 0 || v > 0xf {
		return fmt.Errorf("%s %d fora de 0..15", name, v)
	}
	for _, o := range pairOffsets() {
		e.raw[o+1] = e.raw[o+1]&^(0xf<<shift) | byte(v)<<shift
	}
	return nil
}

func (e *Effect) Speed() (int, error)      { return e.nibble(4, "velocidade") }
func (e *Effect) Brightness() (int, error) { return e.nibble(0, "claridade") }
func (e *Effect) SetSpeed(v int) error     { return e.setNibble(4, v, "velocidade") }
func (e *Effect) SetBrightness(v int) error {
	return e.setNibble(0, v, "claridade")
}
