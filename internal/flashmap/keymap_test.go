package flashmap

import (
	"bytes"
	"os"
	"testing"
)

func load(t *testing.T, name string) []byte {
	t.Helper()
	raw, err := os.ReadFile("testdata/" + name)
	if err != nil {
		t.Fatal(err)
	}
	b, err := ParseHex(string(raw))
	if err != nil {
		t.Fatal(err)
	}
	return b
}

// Intenção: o teclado só aceita pacotes de exatamente 1032 bytes; qualquer outro
// tamanho trava o estágio de dados (firmware/INTEGRACAO_APP.md).
func TestDecodeKeyMapRejeitaTamanhoErrado(t *testing.T) {
	if _, err := DecodeKeyMap(make([]byte, 1031)); err == nil {
		t.Fatal("esperava erro para 1031 bytes")
	}
}

// Intenção: editar uma tecla não pode corromper o resto do pacote (cabeçalho com o
// endereço de flash, bytes desconhecidos): decode -> encode devolve o original.
func TestKeyMapRoundTripPreservaPacote(t *testing.T) {
	orig := load(t, "Full_KEY_MAP.hex")
	km, err := DecodeKeyMap(orig)
	if err != nil {
		t.Fatal(err)
	}
	if got := km.Encode(); !bytes.Equal(got, orig) {
		t.Fatal("round-trip alterou o pacote")
	}
}

// Intenção: posição (coluna, linha) -> registro correto. K = col 8, linha 3 = HID 0x0e
// (confirmado no hardware, firmware/FORMATO.md).
func TestKeyMapAtLocalizaK(t *testing.T) {
	km, _ := DecodeKeyMap(load(t, "Full_KEY_MAP.hex"))
	e := km.At(8, 3)
	if e.Type != TypeHID || e.Code != 0x0e {
		t.Fatalf("K = %+v, queria HID 0x0e", e)
	}
}

// Intenção: remapear (W vira Q) muda só o registro da tecla e nada mais.
func TestKeyMapSetMudaSoUmRegistro(t *testing.T) {
	orig := load(t, "Full_KEY_MAP.hex")
	km, _ := DecodeKeyMap(orig)
	km.Set(8, 3, Entry{Type: TypeHID, Code: 0x14}) // Q
	out := km.Encode()
	diff := 0
	for i := range out {
		if out[i] != orig[i] {
			diff++
		}
	}
	if diff == 0 || diff > 4 {
		t.Fatalf("%d bytes mudaram, esperava 1..4 (um registro)", diff)
	}
	if km.At(8, 3).Code != 0x14 {
		t.Fatal("Set não refletiu em At")
	}
}

// Intenção: coluna/linha fora da grade 21x6 nunca pode escrever fora do registro
// da tecla (corromperia o cabeçalho ou o fim do pacote que vai para a flash).
func TestKeyMapForaDaGradeNaoMexeNoPacote(t *testing.T) {
	orig := load(t, "Full_KEY_MAP.hex")
	km, _ := DecodeKeyMap(orig)
	if err := km.Set(21, 0, Entry{Type: TypeHID, Code: 4}); err == nil {
		t.Fatal("esperava erro para coluna 21")
	}
	if err := km.Set(0, 6, Entry{Type: TypeHID, Code: 4}); err == nil {
		t.Fatal("esperava erro para linha 6")
	}
	if err := km.Set(-1, 0, Entry{Type: TypeHID, Code: 4}); err == nil {
		t.Fatal("esperava erro para coluna negativa")
	}
	if !bytes.Equal(km.Encode(), orig) {
		t.Fatal("Set inválido alterou o pacote")
	}
}
