package hardware

import (
	"fmt"
	"os"
	"path/filepath"
	"strings"

	"github.com/IagoMonte/K500GUI/internal/flashmap"
)

// ExportProfile grava os 3 pacotes como .hex (1 byte por linha, o formato que os scripts do teclado
// leem). É o substituto do envio USB enquanto o transporte real não existe: o guard aprova o perfil
// inteiro (tipo, cabeçalho, catálogo e CheckTransfer) ANTES de qualquer arquivo ser escrito.
func ExportProfile(dir string, keyMap, color, effect []byte) ([]string, error) {
	return ExportProfileWithMacros(dir, nil, keyMap, color, effect)
}

// ExportProfileWithMacros é o ExportProfile de um perfil com macro: escreve também MACROS.hex (macro nil =
// perfil sem macro, e um MACROS.hex velho da pasta é removido para não ser enviado por engano).
func ExportProfileWithMacros(dir string, macro, keyMap, color, effect []byte) ([]string, error) {
	var err error
	if macro != nil {
		err = flashmap.ValidateProfileSetWithMacros(macro, keyMap, color, effect)
	} else {
		err = flashmap.ValidateProfileSet(keyMap, color, effect)
	}
	if err != nil {
		return nil, fmt.Errorf("perfil recusado: %w", err)
	}
	pkts := []struct {
		name string
		b    []byte
	}{{"KEY_MAP.hex", keyMap}, {"RGB_COLOR.hex", color}, {"RGB_EFFECT.hex", effect}}
	if macro != nil {
		pkts = append([]struct {
			name string
			b    []byte
		}{{"MACROS.hex", macro}}, pkts...)
	}
	for _, p := range pkts {
		if err := flashmap.CheckTransfer(profileTransfer(p.b)); err != nil {
			return nil, err
		}
	}
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return nil, err
	}
	if macro == nil {
		if err := os.Remove(filepath.Join(dir, "MACROS.hex")); err != nil && !os.IsNotExist(err) {
			return nil, err
		}
	}
	var files []string
	for _, p := range pkts {
		var sb strings.Builder
		for _, x := range p.b {
			fmt.Fprintf(&sb, "%02x\n", x)
		}
		path := filepath.Join(dir, p.name)
		tmp := path + ".tmp"
		if err := os.WriteFile(tmp, []byte(sb.String()), 0o644); err != nil {
			return files, err
		}
		if err := os.Rename(tmp, path); err != nil {
			return files, err
		}
		files = append(files, path)
	}
	return files, nil
}
