package flashmap

import "fmt"

// RGB é a cor de uma tecla.
type RGB struct{ R, G, B byte }

// Planos em ordem B, G, R de 126 bytes (6 linhas x 21 colunas), nos offsets 8, 134 e 260.
// Posição da LED no plano: linha*21 + coluna (FORMATO.md).
const (
	colorB = 8
	colorG = 134
	colorR = 260
)

// Cabeçalhos aceitos: `06 cmd hi lo 40`, com o endereço de flash que o cmd implica.
var colorHeaders = [][5]byte{
	{0x06, 0x08, 0xb8, 0x00, 0x40},
	{0x06, 0x09, 0xbc, 0x00, 0x40},
}

func validColorHeader(b []byte) bool {
	for _, h := range colorHeaders {
		if [5]byte(b[:5]) == h {
			return true
		}
	}
	return false
}

// Color guarda o pacote RGB_COLOR inteiro; os bytes além dos planos B/G/R são preservados.
type Color struct{ raw [PacketSize]byte }

func DecodeColor(b []byte) (*Color, error) {
	if len(b) != PacketSize {
		return nil, fmt.Errorf("RGB_COLOR tem %d bytes, esperava %d", len(b), PacketSize)
	}
	if !validColorHeader(b) {
		return nil, fmt.Errorf("cabeçalho %x não é de RGB_COLOR", b[:5])
	}
	c := &Color{}
	copy(c.raw[:], b)
	return c, nil
}

func (c *Color) Encode() []byte { return append([]byte(nil), c.raw[:]...) }

func (c *Color) At(col, row int) (RGB, error) {
	if !inGrid(col, row) {
		return RGB{}, fmt.Errorf("posição (%d,%d) fora da grade %dx%d", col, row, Cols, Rows)
	}
	p := row*Cols + col
	return RGB{R: c.raw[colorR+p], G: c.raw[colorG+p], B: c.raw[colorB+p]}, nil
}

func (c *Color) Set(col, row int, v RGB) error {
	if !inGrid(col, row) {
		return fmt.Errorf("posição (%d,%d) fora da grade %dx%d", col, row, Cols, Rows)
	}
	p := row*Cols + col
	c.raw[colorR+p], c.raw[colorG+p], c.raw[colorB+p] = v.R, v.G, v.B
	return nil
}
