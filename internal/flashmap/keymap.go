// Package flashmap lê e escreve os pacotes de 1032 bytes que o teclado grava na flash
// (KEY_MAP, RGB_COLOR, RGB_EFFECT). Formato em firmware/FORMATO.md.
package flashmap

import (
	"bytes"
	"encoding/hex"
	"fmt"
	"strings"
)

const (
	PacketSize = 1032
	keyBase    = 12 // registro i fica em 12 + 4*i
	Cols       = 21
	Rows       = 6
)

// Tipos de registro do KEY_MAP (FORMATO.md).
const (
	TypeHID    byte = 0x00 // código HID padrão
	TypeNative byte = 0x02 // índice na tabela nativa do firmware
	TypeMod    byte = 0x06 // modificador HID (e0..e7)
)

// Entry é um registro de 4 bytes [tipo, b1, b2, código].
type Entry struct {
	Type, B1, B2, Code byte
}

// KeyMap guarda o pacote inteiro: o que não é registro de tecla é preservado como veio.
type KeyMap struct{ raw [PacketSize]byte }

// ParseHex aceita o hex do arquivo (com espaços ou quebras de linha) e devolve os bytes.
func ParseHex(s string) ([]byte, error) {
	return hex.DecodeString(strings.Join(strings.Fields(s), ""))
}

func DecodeKeyMap(b []byte) (*KeyMap, error) {
	if len(b) != PacketSize {
		return nil, fmt.Errorf("KEY_MAP tem %d bytes, esperava %d", len(b), PacketSize)
	}
	if !bytes.Equal(b[:5], keyMapHeader[:5]) {
		return nil, fmt.Errorf("cabeçalho %x não é de KEY_MAP", b[:5])
	}
	km := &KeyMap{}
	copy(km.raw[:], b)
	return km, nil
}

func (k *KeyMap) Encode() []byte { return append([]byte(nil), k.raw[:]...) }

// index: col = i/6, linha = (i%6+1)%6 (a linha 0 vem por último em cada coluna).
func index(col, row int) int { return col*Rows + (row+Rows-1)%Rows }

func inGrid(col, row int) bool { return col >= 0 && col < Cols && row >= 0 && row < Rows }

// At devolve o registro da tecla; fora da grade devolve o registro vazio.
func (k *KeyMap) At(col, row int) Entry {
	if !inGrid(col, row) {
		return Entry{}
	}
	o := keyBase + 4*index(col, row)
	return Entry{k.raw[o], k.raw[o+1], k.raw[o+2], k.raw[o+3]}
}

// Set grava o registro da tecla; fora da grade recusa, sem tocar no pacote.
func (k *KeyMap) Set(col, row int, e Entry) error {
	if !inGrid(col, row) {
		return fmt.Errorf("posição (%d,%d) fora da grade %dx%d", col, row, Cols, Rows)
	}
	o := keyBase + 4*index(col, row)
	k.raw[o], k.raw[o+1], k.raw[o+2], k.raw[o+3] = e.Type, e.B1, e.B2, e.Code
	return nil
}

// Kind é o tipo de um pacote de perfil (1032 bytes).
type Kind int

const (
	KindKeyMap Kind = iota + 1
	KindColor
	KindEffect
	KindMacro
)

func (k Kind) String() string {
	switch k {
	case KindKeyMap:
		return "KEY_MAP"
	case KindColor:
		return "RGB_COLOR"
	case KindEffect:
		return "RGB_EFFECT"
	case KindMacro:
		return "MACROS"
	}
	return "desconhecido"
}
