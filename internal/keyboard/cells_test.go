package keyboard

import (
	"os"
	"testing"

	"github.com/IagoMonte/K500GUI/internal/actions"
	"github.com/IagoMonte/K500GUI/internal/flashmap"
)

func fullKM(t *testing.T) *flashmap.KeyMap {
	t.Helper()
	raw, err := os.ReadFile("../flashmap/testdata/Full_KEY_MAP.hex")
	if err != nil {
		t.Fatal(err)
	}
	b, _ := flashmap.ParseHex(string(raw))
	km, err := flashmap.DecodeKeyMap(b)
	if err != nil {
		t.Fatal(err)
	}
	return km
}

func ids(size string) []string {
	var out []string
	for _, blk := range For(size) {
		for _, r := range blk {
			for _, k := range r.Keys {
				if !k.Blank {
					out = append(out, k.ID)
				}
			}
		}
	}
	return out
}

// Intenção: duas teclas na mesma célula gravariam uma por cima da outra no KEY_MAP e na LED.
func TestCelulasUnicasEdentroDaGrade(t *testing.T) {
	for _, size := range Sizes {
		seen := map[Cell]string{}
		for _, id := range ids(size) {
			c, ok := MatrixCell(size, id)
			if !ok {
				continue
			}
			if c.Col < 0 || c.Col >= flashmap.Cols || c.Row < 0 || c.Row >= flashmap.Rows {
				t.Errorf("%s/%s fora da grade: %+v", size, id, c)
			}
			if prev, dup := seen[c]; dup {
				t.Errorf("%s: %s e %s na mesma célula %+v", size, prev, id, c)
			}
			seen[c] = id
		}
	}
}

// Intenção: a tabela confere com o KEY_MAP real: a ação efetiva na célula de cada tecla é a ação
// natural da tecla. As únicas exceções são as do teclado do usuário (setas no lugar de RAlt, Menu, RCtrl
// e RShift; Esc no lugar do acento grave): elas são o motivo da marca "modificada".
func TestTabelaConfereComOFull(t *testing.T) {
	km := fullKM(t)
	exceptions := map[string]string{"RAlt": "key.Left", "Menu": "key.Down", "RCtrl": "key.Right", "RShift": "key.Up", "`": "key.Esc"}
	for _, size := range Sizes {
		for _, id := range ids(size) {
			c, ok := MatrixCell(size, id)
			if !ok {
				continue
			}
			got, known := actions.FromEntry(km.At(c.Col, c.Row))
			if !known {
				t.Errorf("%s/%s: célula %+v sem ação no Full", size, id, c)
				continue
			}
			want, ok := actions.Natural(id)
			if !ok {
				t.Errorf("%s/%s sem ação natural", size, id)
				continue
			}
			if ex, isEx := exceptions[id]; isEx && (id != "`" || size == "60%" || size == "65%") {
				want, _ = actions.ByID(ex)
			}
			if got.ID != want.ID {
				t.Errorf("%s/%s na célula %+v: Full tem %s, queria %s", size, id, c, got.ID, want.ID)
			}
		}
	}
}

// Intenção: teclas sem célula no KEY_MAP de fábrica não são editáveis (a UI as desativa) em vez de
// gravar numa célula chutada.
func TestTeclasSemCelulaSaoAsEsperadas(t *testing.T) {
	want := map[string][]string{
		"60%": {}, "65%": {"RAlt"}, "70%": {"RAlt", "Ins"}, "100%": {"RAlt", "Ins", "ScrLk"},
	}
	for size, list := range want {
		missing := map[string]bool{}
		for _, id := range ids(size) {
			if _, ok := MatrixCell(size, id); !ok {
				missing[id] = true
			}
		}
		if len(missing) != len(list) {
			t.Errorf("%s: sem célula %v, esperado %v", size, missing, list)
		}
		for _, id := range list {
			if !missing[id] {
				t.Errorf("%s: %s deveria estar sem célula", size, id)
			}
		}
	}
}

// Intenção: posições de LED MEDIDAS no hardware (FORMATO.md, teste de cor por linha/coluna do 60%).
func TestCelulasDeLEDMedidasNoHardware(t *testing.T) {
	want := map[string]Cell{
		"`": {0, 1}, "Backspace": {13, 1}, "Tab": {0, 2}, "]": {12, 2}, "\\": {13, 2}, "Caps": {0, 3}, "K": {8, 3},
		";": {10, 3}, "'": {11, 3}, "Enter": {13, 3}, "LShift": {0, 4}, "Z": {2, 4}, "X": {3, 4}, "M": {8, 4}, ",": {9, 4},
		".": {10, 4}, "/": {11, 4}, "RShift": {13, 4}, "LCtrl": {0, 5}, "Win": {1, 5}, "LAlt": {2, 5}, "Space": {5, 5},
		"RAlt": {8, 5}, "Fn": {9, 5}, "Menu": {12, 5}, "RCtrl": {13, 5},
	}
	for id, c := range want {
		got, ok := LEDCell("60%", id)
		if !ok || got != c {
			t.Errorf("LED de %s = %+v (%v), medido %+v", id, got, ok, c)
		}
	}
}

// A matriz (KEY_MAP) e a LED só diferem na linha 4: a LED tem o slot ISO extra na coluna 1.
func TestMatrizDifereDaLEDSoNaLinha4(t *testing.T) {
	for _, id := range ids("60%") {
		m, _ := MatrixCell("60%", id)
		l, _ := LEDCell("60%", id)
		if m.Row != l.Row {
			t.Errorf("%s: linha mudou", id)
		}
		if m.Row != 4 && m != l {
			t.Errorf("%s: matriz %+v e LED %+v deveriam coincidir fora da linha 4", id, m, l)
		}
	}
	z, _ := MatrixCell("60%", "Z")
	if z != (Cell{1, 4}) {
		t.Errorf("Z na matriz = %+v, queria {1 4}", z)
	}
}

// Só o 60% tem as posições conferidas no teclado do usuário; os outros formatos vêm do padrão de fábrica.
func TestSoO60EValidadoNoHardware(t *testing.T) {
	for _, size := range Sizes {
		if Validated(size) != (size == "60%") {
			t.Errorf("Validated(%s) = %v", size, Validated(size))
		}
	}
}
