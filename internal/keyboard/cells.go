package keyboard

// Cell é uma posição (coluna 0..20, linha 0..5) na grade do teclado.
type Cell struct{ Col, Row int }

// MatrixCell é a célula da tecla no KEY_MAP. Tecla sem célula (ok=false) não é editável.
func MatrixCell(size, id string) (Cell, bool) {
	c, ok := matrix[size][id]
	return c, ok
}

// LEDCell é a célula da tecla no RGB_COLOR e no quadro de LED. Difere da matriz só na linha 4,
// onde a LED tem um slot ISO extra na coluna 1 (firmware/FORMATO.md): Z..RShift ficam +1 coluna.
func LEDCell(size, id string) (Cell, bool) {
	c, ok := MatrixCell(size, id)
	if ok && c.Row == 4 && c.Col >= 1 && c.Col <= 12 {
		c.Col++
	}
	return c, ok
}

// Validated diz se as posições do formato foram conferidas no teclado do usuário (só o 60%).
// Os demais vêm do KEY_MAP de fábrica e valem como derivados.
func Validated(size string) bool { return size == "60%" }
