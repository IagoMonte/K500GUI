package keyboard

import (
	"math"
	"testing"
)

func countKeys(l Layout) (n int) {
	for _, b := range l {
		for _, r := range b {
			for _, key := range r.Keys {
				if !key.Blank {
					n++
				}
			}
		}
	}
	return
}

func rowWidth(r Row) (w float64) {
	for _, key := range r.Keys {
		w += key.W
	}
	return
}

// Se as linhas de um bloco têm larguras diferentes, o teclado desenhado fica torto
// e deixa de refletir o teclado físico.
func TestRowsInABlockAreAligned(t *testing.T) {
	for _, size := range Sizes {
		for bi, b := range For(size) {
			var want float64
			for ri, r := range b {
				w := rowWidth(r)
				// linhas só de espaçador e gaps não participam do alinhamento
				onlyBlank := true
				for _, key := range r.Keys {
					onlyBlank = onlyBlank && key.Blank
				}
				if r.Gap || onlyBlank {
					continue
				}
				if want == 0 {
					want = w
				}
				if math.Abs(w-want) > 1e-9 {
					t.Errorf("%s bloco %d linha %d: largura %.2fu, esperado %.2fu", size, bi, ri, w, want)
				}
			}
		}
	}
}

// Cada formato é um recorte da mesma grade; contagens conferidas contra o mockup.html.
// K500-B61 (60%) tem 61 teclas; trocar isso muda o teclado de referência.
func TestKeyCountPerFormat(t *testing.T) {
	want := map[string]int{"60%": 61, "65%": 68, "70%": 84, "100%": 104}
	for size, n := range want {
		if got := countKeys(For(size)); got != n {
			t.Errorf("%s: %d teclas, esperado %d", size, got, n)
		}
	}
}

// IDs duplicados fariam um vínculo/cor de uma tecla valer para outra (ex.: Shift esq. e dir.).
func TestKeyIDsAreUniqueWithinFormat(t *testing.T) {
	for _, size := range Sizes {
		seen := map[string]bool{}
		for _, b := range For(size) {
			for _, r := range b {
				for _, key := range r.Keys {
					if key.Blank {
						continue
					}
					if key.ID == "" {
						t.Fatalf("%s: tecla sem ID (label %q)", size, key.Label)
					}
					if seen[key.ID] {
						t.Errorf("%s: ID duplicado %q", size, key.ID)
					}
					seen[key.ID] = true
				}
			}
		}
	}
}

// 60% é o padrão e não tem F-row, setas nem navegação (visual.md §5).
func TestSixtyPercentHasNoFRowArrowsOrNav(t *testing.T) {
	forbidden := []string{"F1", "F12", "Up", "Left", "Home", "PgUp", "Del", "Esc"}
	ids := map[string]bool{}
	for _, b := range For("60%") {
		for _, r := range b {
			for _, key := range r.Keys {
				ids[key.ID] = true
			}
		}
	}
	for _, id := range forbidden {
		if ids[id] {
			t.Errorf("60%% não deveria ter %s", id)
		}
	}
}

func TestSixtyPercentHasFiveRows(t *testing.T) {
	if n := len(For("60%")[0]); n != 5 {
		t.Errorf("60%%: %d linhas, esperado 5", n)
	}
}

func TestUnknownSizeIsNil(t *testing.T) {
	if For("42%") != nil {
		t.Error("formato desconhecido deve devolver nil, para o chamador falhar alto")
	}
}

func TestHundredPercentHasThreeBlocks(t *testing.T) {
	if n := len(For("100%")); n != 3 {
		t.Errorf("100%%: %d blocos (principal, nav, numérico), esperado 3", n)
	}
}
