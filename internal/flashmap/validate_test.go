package flashmap

import (
	"bytes"
	"crypto/sha256"
	"encoding/hex"
	"os"
	"strings"
	"testing"
)

// Fixtures reais do teclado (perfis Full e Setas). O hash fixa os arquivos: se alguém
// mexer num .hex, os testes abaixo deixam de provar o que dizem provar.
var fixtures = map[string]struct {
	kind Kind
	sha  string
}{
	"Full_KEY_MAP.hex":     {KindKeyMap, "e2773db8d13662878e5e117999cbef27b529b43f3d8a2e6bde0af33816d51f11"},
	"Full_RGB_COLOR.hex":   {KindColor, "5a86d3689b668b58540bc5ac90039eeabe7d189bed19bc96864f81166485af44"},
	"Full_RGB_EFFECT.hex":  {KindEffect, "20ad30acbbabe5ce08188d4fa9bf61c9c470e43a665b0f4fc61d1e118e1d1384"},
	"Setas_KEY_MAP.hex":    {KindKeyMap, "1cf79ab4334e84c1fde2963f97bb42d2d1eab78aca235a4b6baa8647b12fe8d3"},
	"Setas_RGB_COLOR.hex":  {KindColor, "7e55bfc4b446d66b5d414e77a7059668b6a349c9cb3a35764d53443125976541"},
	"Setas_RGB_EFFECT.hex": {KindEffect, "acb6f25a767d9c90af72061c476fc96f91e975064e835539fcc6ff36a604249d"},
}

func TestFixturesNaoMudaram(t *testing.T) {
	for name, f := range fixtures {
		raw, err := os.ReadFile("testdata/" + name)
		if err != nil {
			t.Fatal(err)
		}
		sum := sha256.Sum256(raw)
		if hex.EncodeToString(sum[:]) != f.sha {
			t.Errorf("%s mudou (sha256 %x)", name, sum)
		}
	}
}

// Intenção: todo .hex real e válido passa pelo validador do seu tipo, e SÓ por ele
// (nenhum pacote pode ser aceito como outro tipo: o tipo decide o endereço de flash).
func TestCadaHexRealPassaNoSeuValidador(t *testing.T) {
	for name, f := range fixtures {
		b := load(t, name)
		kind, err := ValidateProfilePacket(b)
		if err != nil {
			t.Errorf("%s: %v", name, err)
			continue
		}
		if kind != f.kind {
			t.Errorf("%s classificado como %v, queria %v", name, kind, f.kind)
		}
		for _, other := range []struct {
			k Kind
			v func([]byte) error
		}{{KindKeyMap, ValidateKeyMap}, {KindColor, ValidateColor}, {KindEffect, ValidateEffect}} {
			if (other.k == f.kind) != (other.v(b) == nil) {
				t.Errorf("%s: validador de %v respondeu errado", name, other.k)
			}
		}
	}
}

// Cada mutação abaixo é um pacote que NÃO pode chegar ao teclado. O cabeçalho é
// `06 cmd hi lo flags`: cmd e endereço de flash precisam casar exatamente.
func TestCabecalhoRecusaMutacoes(t *testing.T) {
	cases := []struct {
		name   string
		file   string
		mutate func(b []byte) []byte
	}{
		{"tamanho 1031", "Full_KEY_MAP.hex", func(b []byte) []byte { return b[:1031] }},
		{"tamanho 1033", "Full_KEY_MAP.hex", func(b []byte) []byte { return append(b, 0) }},
		{"vazio", "Full_KEY_MAP.hex", func(b []byte) []byte { return nil }},
		{"byte0 diferente de 06", "Full_KEY_MAP.hex", func(b []byte) []byte { b[0] = 0x05; return b }},
		{"cmd desconhecido 05", "Full_KEY_MAP.hex", func(b []byte) []byte { b[1] = 0x05; return b }},
		{"cmd 83 (leitura)", "Full_KEY_MAP.hex", func(b []byte) []byte { b[1] = 0x83; return b }},
		{"keymap com cmd de efeito", "Full_KEY_MAP.hex", func(b []byte) []byte { b[1] = 0x03; return b }},
		{"keymap endereço b600", "Full_KEY_MAP.hex", func(b []byte) []byte { b[2] = 0xb6; return b }},
		{"keymap endereço d800", "Full_KEY_MAP.hex", func(b []byte) []byte { b[2] = 0xd8; return b }},
		{"keymap endereço d401", "Full_KEY_MAP.hex", func(b []byte) []byte { b[3] = 0x01; return b }},
		{"keymap endereço fora da flash gravável 0000", "Full_KEY_MAP.hex", func(b []byte) []byte { b[2], b[3] = 0, 0; return b }},
		{"keymap endereço f000", "Full_KEY_MAP.hex", func(b []byte) []byte { b[2] = 0xf0; return b }},
		{"keymap flags 00", "Full_KEY_MAP.hex", func(b []byte) []byte { b[4] = 0x00; return b }},
		{"keymap byte 5 diferente", "Full_KEY_MAP.hex", func(b []byte) []byte { b[5] = 1; return b }},
		{"keymap byte 11 diferente", "Full_KEY_MAP.hex", func(b []byte) []byte { b[11] = 0; return b }},
		{"color endereço de keymap", "Full_RGB_COLOR.hex", func(b []byte) []byte { b[2] = 0xd4; return b }},
		{"color cmd 09 com endereço b800", "Full_RGB_COLOR.hex", func(b []byte) []byte { b[1] = 0x09; return b }},
		{"color flags 00", "Full_RGB_COLOR.hex", func(b []byte) []byte { b[4] = 0; return b }},
		{"color byte 6 diferente", "Full_RGB_COLOR.hex", func(b []byte) []byte { b[6] = 1; return b }},
		{"effect endereço b800", "Full_RGB_EFFECT.hex", func(b []byte) []byte { b[2] = 0xb8; return b }},
		{"effect flags 40", "Full_RGB_EFFECT.hex", func(b []byte) []byte { b[4] = 0x40; return b }},
		{"effect byte 8 diferente", "Full_RGB_EFFECT.hex", func(b []byte) []byte { b[8] = 1; return b }},
		{"effect sem magia 5aa5 em 14", "Full_RGB_EFFECT.hex", func(b []byte) []byte { b[14] = 0; return b }},
		{"effect sem magia 5aa5 em 78", "Full_RGB_EFFECT.hex", func(b []byte) []byte { b[78] = 0; return b }},
		{"effect sem magia 5aa5 em 137", "Full_RGB_EFFECT.hex", func(b []byte) []byte { b[138] = 0; return b }},
		{"effect modo 2", "Full_RGB_EFFECT.hex", func(b []byte) []byte { b[20] = 2; return b }},
		{"effect id 15", "Full_RGB_EFFECT.hex", func(b []byte) []byte { b[21] = 0x15; return b }},
		{"effect pares com velocidade diferente", "Full_RGB_EFFECT.hex", func(b []byte) []byte { b[39] = 0xf4; return b }},
	}
	for _, c := range cases {
		b := c.mutate(append([]byte(nil), load(t, c.file)...))
		if _, err := ValidateProfilePacket(b); err == nil {
			t.Errorf("%s: aceitou pacote inválido", c.name)
		}
	}
}

// Intenção: o KEY_MAP que vai à flash só pode ter registros do catálogo (FORMATO.md).
// Tipos internos (ajuste de tempo 08, relatório vendor 03, RESET fora do catálogo de envio...) não passam.
func TestKeyMapRecusaRegistrosForaDoCatalogo(t *testing.T) {
	bad := []string{
		"01000000", "03000000", "05000100", "08000100", "09000100", "0a000100",
		"0f000004", "10000000", "11000000", "12000000", "13000000", "21000000", "ff000000",
		"0e000001", "0e000012", "0e000014", "0e0000ff",
		"0b000000", "0c000000", "0d000000", "0b000100",
		"00010000", "00000100", "02000020", "0200001e", "060000e8", "060000df",
		"07000005", "07010000", "04010000", "040300e9", "20000001", "20010000",
	}
	for _, rec := range bad {
		km, _ := DecodeKeyMap(load(t, "Full_KEY_MAP.hex"))
		_ = km.Set(8, 3, Entry{rec0(rec), rec1(rec), rec2(rec), rec3(rec)})
		if err := ValidateKeyMap(km.Encode()); err == nil {
			t.Errorf("registro %s aceito", rec)
		}
	}
	good := []string{
		"00000004", "000000e7", "0200001d", "060000e0", "060000e7",
		"040000e9", "040002ff", "07000000", "07000004",
		"0b000300", "0c000300", "0d000300",
		"0e000000", "0e000005", "0e000007", "0e000009", "0e000013", "20000000",
	}
	for _, rec := range good {
		km, _ := DecodeKeyMap(load(t, "Full_KEY_MAP.hex"))
		_ = km.Set(8, 3, Entry{rec0(rec), rec1(rec), rec2(rec), rec3(rec)})
		if err := ValidateKeyMap(km.Encode()); err != nil {
			t.Errorf("registro %s recusado: %v", rec, err)
		}
	}
}

func rec(s string, i int) byte {
	b, _ := hex.DecodeString(s)
	return b[i]
}
func rec0(s string) byte { return rec(s, 0) }
func rec1(s string) byte { return rec(s, 1) }
func rec2(s string) byte { return rec(s, 2) }
func rec3(s string) byte { return rec(s, 3) }

// Intenção: um perfil completo são exatamente 3 pacotes de 1032 bytes: KEY_MAP, RGB_COLOR
// e RGB_EFFECT, um de cada. Repetir, faltar ou trocar o tipo é recusado.
func TestPerfilCompletoSaoTresPacotes(t *testing.T) {
	km, co, ef := load(t, "Full_KEY_MAP.hex"), load(t, "Full_RGB_COLOR.hex"), load(t, "Full_RGB_EFFECT.hex")
	if err := ValidateProfileSet(km, co, ef); err != nil {
		t.Fatal(err)
	}
	if ValidateProfileSet(km, km, ef) == nil {
		t.Fatal("aceitou KEY_MAP no lugar do RGB_COLOR")
	}
	if ValidateProfileSet(ef, co, km) == nil {
		t.Fatal("aceitou os pacotes fora de ordem de tipo")
	}
	if ValidateProfileSet(km, co, nil) == nil {
		t.Fatal("aceitou perfil sem RGB_EFFECT")
	}
	if ValidateProfileSet(km, co, ef[:1031]) == nil {
		t.Fatal("aceitou RGB_EFFECT truncado")
	}
}

// Quadro ao vivo (ID 8): 382 bytes, `08 00 00 00`, e nunca a tripla (coluna 0, linha 0):
// ela faz a coluna 13 piscar (firmware/README.md).
func liveFrame() []byte {
	f := make([]byte, 382)
	f[0] = 0x08
	for i := 7; i < len(f); i++ { // dados a partir da tripla da tecla ESC (byte 7)
		f[i] = 0x10
	}
	return f
}

func TestQuadroAoVivoValido(t *testing.T) {
	if err := ValidateLiveFrame(liveFrame()); err != nil {
		t.Fatal(err)
	}
}

func TestQuadroAoVivoRecusaMutacoes(t *testing.T) {
	cases := map[string]func(f []byte) []byte{
		"381 bytes":           func(f []byte) []byte { return f[:381] },
		"383 bytes":           func(f []byte) []byte { return append(f, 0) },
		"byte0 06 (perfil!)":  func(f []byte) []byte { f[0] = 0x06; return f },
		"byte0 00":            func(f []byte) []byte { f[0] = 0; return f },
		"cabeçalho byte 1":    func(f []byte) []byte { f[1] = 1; return f },
		"cabeçalho byte 2":    func(f []byte) []byte { f[2] = 1; return f },
		"cabeçalho byte 3":    func(f []byte) []byte { f[3] = 1; return f },
		"tripla (0,0) byte 4": func(f []byte) []byte { f[4] = 1; return f },
		"tripla (0,0) byte 5": func(f []byte) []byte { f[5] = 1; return f },
		"tripla (0,0) byte 6": func(f []byte) []byte { f[6] = 1; return f },
	}
	for name, m := range cases {
		if ValidateLiveFrame(m(liveFrame())) == nil {
			t.Errorf("%s: aceitou quadro inválido", name)
		}
	}
}

func TestParseHexEstrito(t *testing.T) {
	if _, err := ParseHex(strings.Repeat("0g", 4)); err == nil {
		t.Fatal("aceitou caractere não hexadecimal")
	}
	if _, err := ParseHex("0"); err == nil {
		t.Fatal("aceitou número ímpar de dígitos")
	}
	// o bug real de 2026-12-01: "\n" literal (barra + n) em vez de quebra de linha
	if _, err := ParseHex(`06\n04\nd4`); err == nil {
		t.Fatal("aceitou \\n literal")
	}
	b, err := ParseHex("06\n04 d4\t00")
	if err != nil || !bytes.Equal(b, []byte{6, 4, 0xd4, 0}) {
		t.Fatalf("hex válido com espaços/quebras recusado: %v %x", err, b)
	}
}

// Intenção: exaustivo. Dos 2^32 registros possíveis, o conjunto aceito é exatamente o catálogo
// (conferido por tipo x código com b1/b2 no valor normal). Qualquer função nova nasce recusada.
func TestCatalogoAceitaSoOQueEstaListado(t *testing.T) {
	accepted := map[[2]byte]bool{}
	for typ := 0; typ < 256; typ++ {
		for code := 0; code < 256; code++ {
			for _, b2 := range []byte{0, 3} { // b2 normal: 0, ou 3 nos tipos de LED
				if (Entry{byte(typ), 0, b2, byte(code)}).Validate() == nil {
					accepted[[2]byte{byte(typ), byte(code)}] = true
				}
			}
		}
	}
	want := map[[2]byte]bool{}
	for c := 0; c < 256; c++ {
		want[[2]byte{0x00, byte(c)}] = true // HID
		want[[2]byte{0x04, byte(c)}] = true // consumer (b2 0 aceita qualquer código)
	}
	for c := 0; c <= 0x1d; c++ {
		want[[2]byte{0x02, byte(c)}] = true
	}
	for c := 0xe0; c <= 0xe7; c++ {
		want[[2]byte{0x06, byte(c)}] = true
	}
	for c := 0; c <= 4; c++ {
		want[[2]byte{0x07, byte(c)}] = true
	}
	for _, typ := range []byte{0x0b, 0x0c, 0x0d} {
		want[[2]byte{typ, 0}] = true
	}
	for _, c := range []byte{0x00, 0x05, 0x07, 0x09, 0x13} {
		want[[2]byte{0x0e, c}] = true
	}
	want[[2]byte{0x20, 0}] = true
	for k := range accepted {
		if !want[k] {
			t.Errorf("aceito fora do catálogo: tipo %02x código %02x", k[0], k[1])
		}
	}
	for k := range want {
		if !accepted[k] {
			t.Errorf("do catálogo e recusado: tipo %02x código %02x", k[0], k[1])
		}
	}
}

// Intenção: o RGB_EFFECT é uma área só parcialmente decifrada. Fora do modo, do ID, dos nibbles de
// velocidade/claridade e do primeiro byte dos pares (00 ou 07, os dois vistos nos perfis reais), todo
// byte tem de ser igual ao do perfil Full: um byte que ninguém entende não vai para a flash.
func TestEffectRecusaQualquerByteDesconhecido(t *testing.T) {
	orig := load(t, "Full_RGB_EFFECT.hex")
	pairs := map[int]bool{}
	for _, o := range pairOffsets() {
		pairs[o], pairs[o+1] = true, true
	}
	for i := 3; i < len(orig); i++ { // 0..2 é o cabeçalho, já coberto em TestCabecalhoRecusaMutacoes
		if i == effectMode || i == effectID || pairs[i] {
			continue
		}
		b := append([]byte(nil), orig...)
		b[i] ^= 0x01
		if err := ValidateEffect(b); err == nil {
			t.Errorf("byte %d alterado (%02x -> %02x) foi aceito", i, orig[i], b[i])
		}
	}
}

func TestEffectPrimeiroByteDoParSoAceitaOsVistosNosPerfisReais(t *testing.T) {
	orig := load(t, "Full_RGB_EFFECT.hex")
	for _, o := range pairOffsets() {
		for v := 0; v < 256; v++ {
			b := append([]byte(nil), orig...)
			b[o] = byte(v)
			err := ValidateEffect(b)
			if ok := v == 0x00 || v == 0x07; ok != (err == nil) {
				t.Fatalf("par em %d, primeiro byte %02x: aceito=%v", o, v, err == nil)
			}
		}
	}
}
