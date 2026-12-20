package flashmap

import (
	"bytes"
	"testing"
)

// Intenção: K = coluna 8, linha 3 está nos offsets 79 (B), 205 (G) e 331 (R) do pacote
// (validado no hardware, FORMATO.md). Se a ordem dos planos mudar, a cor da tecla errada acende.
func TestColorLocalizaKNosTresPlanos(t *testing.T) {
	c, err := DecodeColor(load(t, "Full_RGB_COLOR.hex"))
	if err != nil {
		t.Fatal(err)
	}
	if err := c.Set(8, 3, RGB{R: 0x11, G: 0x22, B: 0x33}); err != nil {
		t.Fatal(err)
	}
	out := c.Encode()
	if out[79] != 0x33 || out[205] != 0x22 || out[331] != 0x11 {
		t.Fatalf("B/G/R em 79/205/331 = %02x/%02x/%02x, queria 33/22/11", out[79], out[205], out[331])
	}
	got, _ := c.At(8, 3)
	if got != (RGB{R: 0x11, G: 0x22, B: 0x33}) {
		t.Fatalf("At = %+v", got)
	}
}

func TestColorSetMudaSoTresBytes(t *testing.T) {
	orig := load(t, "Full_RGB_COLOR.hex")
	c, _ := DecodeColor(orig)
	_ = c.Set(8, 3, RGB{R: 1, G: 2, B: 3})
	if d := changedBytes(orig, c.Encode()); len(d) > 3 {
		t.Fatalf("%d bytes mudaram, esperava no máximo 3", len(d))
	}
}

func TestColorRoundTripPreservaPacote(t *testing.T) {
	for _, f := range []string{"Full_RGB_COLOR.hex", "Setas_RGB_COLOR.hex"} {
		orig := load(t, f)
		c, err := DecodeColor(orig)
		if err != nil {
			t.Fatal(f, err)
		}
		if !bytes.Equal(c.Encode(), orig) {
			t.Fatal(f, "round-trip alterou o pacote")
		}
	}
}

func TestColorForaDaGradeRecusa(t *testing.T) {
	orig := load(t, "Full_RGB_COLOR.hex")
	c, _ := DecodeColor(orig)
	if c.Set(21, 0, RGB{}) == nil || c.Set(0, 6, RGB{}) == nil || c.Set(-1, 0, RGB{}) == nil {
		t.Fatal("esperava erro fora da grade 21x6")
	}
	if _, err := c.At(21, 0); err == nil {
		t.Fatal("At fora da grade deveria falhar")
	}
	if !bytes.Equal(c.Encode(), orig) {
		t.Fatal("Set inválido alterou o pacote")
	}
}
