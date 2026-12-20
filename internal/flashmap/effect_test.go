package flashmap

import (
	"bytes"
	"testing"
)

func loadEffect(t *testing.T) (*Effect, []byte) {
	t.Helper()
	orig := load(t, "Full_RGB_EFFECT.hex")
	e, err := DecodeEffect(orig)
	if err != nil {
		t.Fatal(err)
	}
	return e, orig
}

func changedBytes(a, b []byte) []int {
	var idx []int
	for i := range a {
		if a[i] != b[i] {
			idx = append(idx, i)
		}
	}
	return idx
}

// Intenção: os bytes 2-3 do cabeçalho são o endereço de flash (b600). Um pacote com outro
// cabeçalho gravaria em outro lugar da flash: nunca aceitar.
func TestDecodeEffectRecusaCabecalhoOuTamanhoErrado(t *testing.T) {
	if _, err := DecodeEffect(make([]byte, 1031)); err == nil {
		t.Fatal("esperava erro para 1031 bytes")
	}
	bad := load(t, "Full_RGB_EFFECT.hex")
	bad[2] = 0xd4 // endereço do KEY_MAP
	if _, err := DecodeEffect(bad); err == nil {
		t.Fatal("aceitou cabeçalho com endereço de flash diferente de b600")
	}
	km := load(t, "Full_KEY_MAP.hex")
	if _, err := DecodeEffect(km); err == nil {
		t.Fatal("aceitou um KEY_MAP como RGB_EFFECT")
	}
}

func TestEffectRoundTripPreservaPacote(t *testing.T) {
	e, orig := loadEffect(t)
	if !bytes.Equal(e.Encode(), orig) {
		t.Fatal("round-trip alterou o pacote")
	}
}

// Intenção: Full usa o efeito nativo 0b (onda de arco-íris) com velocidade e claridade 4.
func TestEffectLeValoresDoFull(t *testing.T) {
	e, _ := loadEffect(t)
	if e.Mode() != ModeNative || e.ID() != 0x0b {
		t.Fatalf("modo %d id %#x, queria nativo 0x0b", e.Mode(), e.ID())
	}
	if s, err := e.Speed(); err != nil || s != 4 {
		t.Fatalf("velocidade %d (%v), queria 4", s, err)
	}
	if b, err := e.Brightness(); err != nil || b != 4 {
		t.Fatalf("claridade %d (%v), queria 4", b, err)
	}
}

// Intenção: velocidade é o nibble ALTO e claridade o BAIXO do segundo byte dos 27 pares
// `07 44`; mexer em um não pode mexer no outro nem em nenhum outro byte do pacote.
func TestEffectSetSpeedMudaSoNibbleAltoDosPares(t *testing.T) {
	e, orig := loadEffect(t)
	if err := e.SetSpeed(0xf); err != nil {
		t.Fatal(err)
	}
	out := e.Encode()
	diff := changedBytes(orig, out)
	if len(diff) != 27 {
		t.Fatalf("%d bytes mudaram, esperava 27 (um por par)", len(diff))
	}
	for _, i := range diff {
		if out[i] != 0xf4 {
			t.Fatalf("byte %d = %#x, queria f4 (velocidade f, claridade 4 preservada)", i, out[i])
		}
	}
	if b, _ := e.Brightness(); b != 4 {
		t.Fatalf("claridade mudou para %d", b)
	}
}

func TestEffectSetBrightnessMudaSoNibbleBaixoDosPares(t *testing.T) {
	e, orig := loadEffect(t)
	if err := e.SetBrightness(1); err != nil {
		t.Fatal(err)
	}
	out := e.Encode()
	diff := changedBytes(orig, out)
	if len(diff) != 27 {
		t.Fatalf("%d bytes mudaram, esperava 27", len(diff))
	}
	for _, i := range diff {
		if out[i] != 0x41 {
			t.Fatalf("byte %d = %#x, queria 41", i, out[i])
		}
	}
	if s, _ := e.Speed(); s != 4 {
		t.Fatalf("velocidade mudou para %d", s)
	}
}

// Intenção: um nibble é 0..15; 16 estouraria para o outro nibble e corromperia o par.
func TestEffectRecusaNibbleForaDaFaixa(t *testing.T) {
	e, orig := loadEffect(t)
	if e.SetSpeed(16) == nil || e.SetSpeed(-1) == nil || e.SetBrightness(16) == nil || e.SetBrightness(-1) == nil {
		t.Fatal("esperava erro fora de 0..15")
	}
	if !bytes.Equal(e.Encode(), orig) {
		t.Fatal("valor inválido alterou o pacote")
	}
}

// Intenção: só existem efeitos nativos 00..14 (15 e 16 são "desligado" medido, acima disso
// é desconhecido); modo é 0 (efeito nativo) ou 1 (cor por tecla).
func TestEffectSetIDeModo(t *testing.T) {
	e, orig := loadEffect(t)
	if err := e.SetID(0x14); err != nil {
		t.Fatal(err)
	}
	if e.ID() != 0x14 {
		t.Fatal("SetID não refletiu")
	}
	if err := e.SetID(0x15); err == nil {
		t.Fatal("aceitou efeito 0x15 (fora da tabela nativa 00..14)")
	}
	if err := e.SetMode(ModeKeyColor); err != nil || e.Mode() != ModeKeyColor {
		t.Fatal("SetMode(cor por tecla) falhou")
	}
	if err := e.SetMode(2); err == nil {
		t.Fatal("aceitou modo 2")
	}
	diff := changedBytes(orig, e.Encode())
	if len(diff) != 2 || diff[0] != 20 || diff[1] != 21 {
		t.Fatalf("mudaram os bytes %v, esperava só 20 e 21", diff)
	}
}

// Intenção: se os pares divergem (pacote editado por fora), não adivinhar um valor:
// falhar alto em vez de mostrar uma velocidade que não vale para o teclado todo.
func TestEffectParesDivergentesFalhamAlto(t *testing.T) {
	orig := load(t, "Full_RGB_EFFECT.hex")
	orig[39] = 0xf4
	e, err := DecodeEffect(orig)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := e.Speed(); err == nil {
		t.Fatal("Speed deveria falhar com pares divergentes")
	}
}
