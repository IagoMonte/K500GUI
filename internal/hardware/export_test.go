package hardware

import (
	"bytes"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/IagoMonte/K500GUI/internal/flashmap"
)

func readHex(t *testing.T, path string) []byte {
	t.Helper()
	raw, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	b, err := flashmap.ParseHex(string(raw))
	if err != nil {
		t.Fatal(err)
	}
	return b
}

// Intenção: o exportador grava os 3 .hex no formato que os scripts do teclado leem (1 byte por linha),
// idênticos aos pacotes validados, e só depois de o guard aprovar o perfil inteiro.
func TestExportProfileGravaOsTresHex(t *testing.T) {
	dir := t.TempDir()
	km, co, ef := fullProfile(t)
	files, err := ExportProfile(dir, km, co, ef)
	if err != nil {
		t.Fatal(err)
	}
	want := map[string][]byte{"KEY_MAP.hex": km, "RGB_COLOR.hex": co, "RGB_EFFECT.hex": ef}
	if len(files) != 3 {
		t.Fatalf("%d arquivos, queria 3", len(files))
	}
	for name, b := range want {
		got := readHex(t, filepath.Join(dir, name))
		if !bytes.Equal(got, b) {
			t.Errorf("%s difere do pacote", name)
		}
		raw, _ := os.ReadFile(filepath.Join(dir, name))
		if len(raw) != 3096 || strings.Count(string(raw), "\n") != 1032 {
			t.Errorf("%s: formato esperado 1032 linhas, %d bytes", name, len(raw))
		}
	}
	// formato idêntico ao que o ProfileSwitcher lê (o Full do usuário)
	orig, _ := os.ReadFile("../flashmap/testdata/Full_KEY_MAP.hex")
	if got, _ := os.ReadFile(filepath.Join(dir, "KEY_MAP.hex")); !bytes.Equal(bytes.TrimSpace(got), bytes.TrimSpace(orig)) {
		t.Error("o KEY_MAP exportado não tem o mesmo texto do Full original")
	}
}

// Intenção: pacote inválido => NENHUM arquivo é escrito (nada meio gerado para alguém enviar sem ver).
func TestExportProfileInvalidoNaoEscreveNada(t *testing.T) {
	dir := t.TempDir()
	km, co, ef := fullProfile(t)
	km[2] = 0xe0 // endereço de flash trocado
	if _, err := ExportProfile(dir, km, co, ef); err == nil {
		t.Fatal("aceitou KEY_MAP com endereço trocado")
	}
	entries, _ := os.ReadDir(dir)
	if len(entries) != 0 {
		t.Fatalf("escreveu %d arquivos com pacote inválido", len(entries))
	}
}

func TestExportProfileCriaODiretorioEsobrescreve(t *testing.T) {
	dir := filepath.Join(t.TempDir(), "a", "b")
	km, co, ef := fullProfile(t)
	for i := 0; i < 2; i++ {
		if _, err := ExportProfile(dir, km, co, ef); err != nil {
			t.Fatal(err)
		}
	}
	if _, err := os.Stat(filepath.Join(dir, "KEY_MAP.hex")); err != nil {
		t.Fatal(err)
	}
}
