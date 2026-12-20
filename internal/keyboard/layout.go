// Package keyboard define os layouts visuais (60/65/70/100) do mockup.html.
// O ID de uma tecla é estável (usado em binds e cores); o Label é só o que aparece na tecla.
package keyboard

// Key é uma tecla (ou espaçador, se Blank) com largura W em unidades de tecla.
type Key struct {
	ID    string  `json:"id"`
	Label string  `json:"label"`
	W     float64 `json:"w"`
	Blank bool    `json:"blank,omitempty"`
}

// Row é uma linha de teclas; Gap é uma linha vazia de separação (ex.: entre F-row e números).
type Row struct {
	Keys []Key `json:"keys,omitempty"`
	Gap  bool  `json:"gap,omitempty"`
}

// Block é um grupo de linhas (bloco principal, navegação, numérico).
type Block []Row

// Layout é a lista de blocos exibidos lado a lado.
type Layout []Block

// Sizes é a ordem dos formatos no seletor.
var Sizes = []string{"60%", "65%", "70%", "100%"}

func k(id string, w float64) Key         { return Key{ID: id, Label: id, W: w} }
func kl(id, label string, w float64) Key { return Key{ID: id, Label: label, W: w} }
func blank(w float64) Key                { return Key{W: w, Blank: true} }
func row(keys ...Key) Row                { return Row{Keys: keys} }
func gap() Row                           { return Row{Gap: true} }

func keys(ids ...string) []Key {
	out := make([]Key, len(ids))
	for i, id := range ids {
		out[i] = k(id, 1)
	}
	return out
}

func join(parts ...[]Key) []Key {
	var out []Key
	for _, p := range parts {
		out = append(out, p...)
	}
	return out
}

func one(key Key) []Key { return []Key{key} }

// Linhas compartilhadas entre formatos (a grade base de visual.md §5).
func numberRow() []Key {
	return join(keys("`", "1", "2", "3", "4", "5", "6", "7", "8", "9", "0", "-", "="), one(k("Backspace", 2)))
}
func qwertyRow() []Key {
	return join(one(k("Tab", 1.5)), keys("Q", "W", "E", "R", "T", "Y", "U", "I", "O", "P", "[", "]"), one(k("\\", 1.5)))
}
func asdfRow() []Key {
	return join(one(k("Caps", 1.75)), keys("A", "S", "D", "F", "G", "H", "J", "K", "L", ";", "'"), one(k("Enter", 2.25)))
}
func shiftRow(rightShift float64) []Key {
	return join(one(kl("LShift", "Shift", 2.25)), keys("Z", "X", "C", "V", "B", "N", "M", ",", ".", "/"), one(kl("RShift", "Shift", rightShift)))
}

func mainBlock() Block {
	fRow := join(
		one(k("Esc", 1)), one(blank(1)),
		keys("F1", "F2", "F3", "F4"), one(blank(.5)),
		keys("F5", "F6", "F7", "F8"), one(blank(.5)),
		keys("F9", "F10", "F11", "F12"),
	)
	return Block{
		row(fRow...),
		gap(),
		row(numberRow()...),
		row(qwertyRow()...),
		row(asdfRow()...),
		row(shiftRow(2.75)...),
		row(
			kl("LCtrl", "Ctrl", 1.25), k("Win", 1.25), kl("LAlt", "Alt", 1.25),
			kl("Space", "Espaço", 6.25),
			kl("RAlt", "Alt", 1.25), k("Fn", 1.25), k("Menu", 1.25), kl("RCtrl", "Ctrl", 1.25),
		),
	}
}

func navBlock() Block {
	return Block{
		row(keys("PrtSc", "ScrLk", "Pause")...),
		gap(),
		row(keys("Ins", "Home", "PgUp")...),
		row(keys("Del", "End", "PgDn")...),
		row(blank(1)),
		row(blank(1), kl("Up", "↑", 1), blank(1)),
		row(kl("Left", "←", 1), kl("Down", "↓", 1), kl("Right", "→", 1)),
	}
}

func numBlock() Block {
	return Block{
		row(blank(1)),
		gap(),
		row(kl("NumLock", "Num", 1), kl("Num/", "/", 1), kl("Num*", "*", 1), kl("Num-", "-", 1)),
		row(kl("Num7", "7", 1), kl("Num8", "8", 1), kl("Num9", "9", 1), kl("Num+", "+", 1)),
		row(kl("Num4", "4", 1), kl("Num5", "5", 1), kl("Num6", "6", 1), blank(1)),
		row(kl("Num1", "1", 1), kl("Num2", "2", 1), kl("Num3", "3", 1), kl("NumEnter", "Ent", 1)),
		row(kl("Num0", "0", 2), kl("Num.", ".", 1), blank(1)),
	}
}

// compactBottom é a linha inferior dos formatos 65/70: setas encaixadas.
func compactBottom() []Key {
	return []Key{
		kl("LCtrl", "Ctrl", 1.25), k("Win", 1.25), kl("LAlt", "Alt", 1.25),
		kl("Space", "Espaço", 6.25),
		kl("RAlt", "Alt", 1), k("Fn", 1), kl("RCtrl", "Ctrl", 1),
		kl("Left", "←", 1), kl("Down", "↓", 1), kl("Right", "→", 1),
	}
}

// compact65 monta o bloco único do 65%; com fRow vira o 70%.
func compact(withF bool) Block {
	b := Block{}
	if withF {
		b = append(b, row(keys("Esc", "F1", "F2", "F3", "F4", "F5", "F6", "F7", "F8", "F9", "F10", "F11", "F12", "PrtSc", "Ins", "Del")...))
	}
	rightCol := func(id string) []Key { return one(k(id, 1)) }
	firstCol, secondCol := "Home", "PgUp"
	if !withF {
		firstCol, secondCol = "Del", "PgUp" // 65%: Del / PgUp / PgDn / End
	}
	b = append(b,
		row(join(numberRow(), rightCol(firstCol))...),
		row(join(qwertyRow(), rightCol(secondCol))...),
		row(join(asdfRow(), rightCol("PgDn"))...),
		row(join(
			one(kl("LShift", "Shift", 2.25)), keys("Z", "X", "C", "V", "B", "N", "M", ",", ".", "/"),
			one(kl("RShift", "Shift", 1.75)), one(kl("Up", "↑", 1)), rightCol("End"),
		)...),
		row(compactBottom()...),
	)
	return b
}

// For devolve o layout do formato (60%, 65%, 70% ou 100%); nil se desconhecido.
func For(size string) Layout {
	switch size {
	case "60%":
		return Layout{mainBlock()[2:]}
	case "65%":
		return Layout{compact(false)}
	case "70%":
		return Layout{compact(true)}
	case "100%":
		return Layout{mainBlock(), navBlock(), numBlock()}
	}
	return nil
}

// All devolve todos os formatos, indexados pelo nome.
func All() map[string]Layout {
	m := make(map[string]Layout, len(Sizes))
	for _, s := range Sizes {
		m[s] = For(s)
	}
	return m
}
