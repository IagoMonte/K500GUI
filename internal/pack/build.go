// Package pack monta, a partir do perfil da UI, os 3 pacotes de 1032 bytes que o teclado grava
// (KEY_MAP, RGB_COLOR, RGB_EFFECT). A base é o perfil Full; depois será o padrão do fabricante.
package pack

import (
	_ "embed"
	"errors"
	"fmt"
	"math"
	"strconv"

	"github.com/IagoMonte/K500GUI/internal/actions"
	"github.com/IagoMonte/K500GUI/internal/flashmap"
	"github.com/IagoMonte/K500GUI/internal/keyboard"
	"github.com/IagoMonte/K500GUI/internal/profile"
)

//go:embed base/KEY_MAP.hex
var baseKeyMap string

//go:embed base/RGB_COLOR.hex
var baseColor string

//go:embed base/RGB_EFFECT.hex
var baseEffect string

// Packets são os pacotes de um perfil, prontos para o guard. Macro só existe se o perfil tem tecla vinculada
// a macro; ela é gravada ANTES do KeyMap (gravar macro restaura o KEY_MAP de fábrica).
type Packets struct{ Macro, KeyMap, Color, Effect []byte }

// Slot de cor do modo cor por tecla (firmware/FORMATO.md): `06 09 bc 00 40`.
var staticColorHeader = []byte{0x06, 0x09, 0xbc, 0x00, 0x40}

func base(hex string) []byte {
	b, err := flashmap.ParseHex(hex)
	if err != nil {
		panic("base embutida inválida: " + err.Error()) // erro de build, nunca de uso
	}
	return b
}

func parseRGB(s string) (flashmap.RGB, error) {
	if len(s) != 7 || s[0] != '#' {
		return flashmap.RGB{}, fmt.Errorf("cor inválida %q", s)
	}
	n, err := strconv.ParseUint(s[1:], 16, 24)
	if err != nil {
		return flashmap.RGB{}, fmt.Errorf("cor inválida %q", s)
	}
	return flashmap.RGB{R: byte(n >> 16), G: byte(n >> 8), B: byte(n)}, nil
}

// Build gera os pacotes do perfil `idx` (a aba ativa) do estado. Valida só esse perfil (o problema de um
// não bloqueia os outros) e a saída. Remap de tecla que o layout não tem fica de fora: não há célula.
func Build(s profile.State, idx int) (Packets, error) {
	if idx < 0 || idx >= len(s.Profiles) {
		return Packets{}, fmt.Errorf("perfil %d inexistente", idx)
	}
	p := s.Profiles[idx]
	km0 := map[string]string{}
	for key, id := range p.KeyMap {
		if _, ok := keyboard.MatrixCell(s.Size, key); ok || !anyCell(key) {
			km0[key] = id // com célula aqui, ou tecla que não existe em lugar nenhum: a validação decide
		}
	}
	p.KeyMap = km0
	if err := (profile.State{Size: s.Size, Profiles: []profile.Profile{p}, Macros: s.Macros}).Validate(); err != nil {
		return Packets{}, err
	}
	mode, _ := profile.ModeByKey(p.LED.Mode)

	eff, err := flashmap.DecodeEffect(base(baseEffect))
	if err != nil {
		return Packets{}, err
	}
	if mode.Native {
		err = errors.Join(eff.SetMode(flashmap.ModeNative), eff.SetID(mode.EffectID))
	} else {
		err = eff.SetMode(flashmap.ModeKeyColor)
	}
	err = errors.Join(err, eff.SetSpeed(p.LED.Spd), eff.SetBrightness(p.LED.Bri))
	if err != nil {
		return Packets{}, err
	}

	color := base(baseColor)
	if !mode.Native {
		if color, err = staticColor(s.Size, p); err != nil {
			return Packets{}, err
		}
	}

	km, err := flashmap.DecodeKeyMap(base(baseKeyMap))
	if err != nil {
		return Packets{}, err
	}
	for key, id := range p.KeyMap {
		cell, _ := keyboard.MatrixCell(s.Size, key) // existência já validada por s.Validate
		a, _ := actions.ByID(id)
		if err := km.Set(cell.Col, cell.Row, a.Entry); err != nil {
			return Packets{}, err
		}
	}

	macro, err := bindMacros(s, p, km)
	if err != nil {
		return Packets{}, err
	}

	out := Packets{Macro: macro, KeyMap: km.Encode(), Color: color, Effect: eff.Encode()}
	if macro != nil {
		err = flashmap.ValidateProfileSetWithMacros(out.Macro, out.KeyMap, out.Color, out.Effect)
	} else {
		err = flashmap.ValidateProfileSet(out.KeyMap, out.Color, out.Effect)
	}
	if err != nil {
		return Packets{}, fmt.Errorf("pacotes gerados recusados pelo guard: %w", err)
	}
	return out, nil
}

// bindMacros escreve no KEY_MAP o vínculo `10 00 01 N` das teclas do perfil e devolve o pacote com as macros do
// estado, cada uma no slot do seu índice. Tecla sem célula neste layout fica de fora, como o remap; sem
// nenhum vínculo efetivo não há pacote (nil). Vincular macro sem passos é erro.
func bindMacros(s profile.State, p profile.Profile, km *flashmap.KeyMap) ([]byte, error) {
	bound := 0
	for key, idx := range p.Binds {
		cell, ok := keyboard.MatrixCell(s.Size, key)
		if !ok {
			continue
		}
		if len(s.Macros[idx].Steps) == 0 {
			return nil, fmt.Errorf("macro %q está vazia: grave ou monte os passos antes de vincular", s.Macros[idx].Name)
		}
		if err := km.Set(cell.Col, cell.Row, flashmap.Entry{Type: flashmap.TypeMacro, B2: 1, Code: byte(idx)}); err != nil {
			return nil, err
		}
		bound++
	}
	if bound == 0 {
		return nil, nil
	}
	slots := make([]flashmap.MacroSlot, len(s.Macros))
	for i, m := range s.Macros {
		if len(m.Steps) == 0 {
			continue
		}
		var err error
		if slots[i], err = m.Slot(); err != nil {
			return nil, fmt.Errorf("macro %q: %w", m.Name, err)
		}
	}
	return flashmap.EncodeMacros(slots)
}

// staticColor pinta o RGB_COLOR: cor global em todas as teclas do formato, cor própria por cima,
// o resto preto. O corpo parte de zero (a base do Full tem um padrão que não é o do perfil).
func staticColor(size string, p profile.Profile) ([]byte, error) {
	raw := make([]byte, flashmap.PacketSize)
	copy(raw, staticColorHeader)
	c, err := flashmap.DecodeColor(raw)
	if err != nil {
		return nil, err
	}
	global, err := parseRGB(p.LED.Color)
	if err != nil {
		return nil, err
	}
	for _, id := range keyIDs(size) {
		cell, ok := keyboard.LEDCell(size, id)
		if !ok {
			continue
		}
		v := global
		if own, has := p.LED.Keys[id]; has {
			if v, err = parseRGB(own); err != nil {
				return nil, err
			}
		}
		if err := c.Set(cell.Col, cell.Row, scaleRGB(v, p.LED.Bri)); err != nil {
			return nil, err
		}
	}
	return c.Encode(), nil
}

// brightnessLevel[b] é a fração da cor gravada para o brilho b (1..4): gama 2,2, ou seja (b/4)^2,2, que dá
// degraus de brilho percebido iguais. O teclado ignora o nibble de brilho do RGB_EFFECT no modo Estático
// e a escala linear (25/50/75/100%) deixou os níveis 2, 3 e 4 indistinguíveis (hardware, 2026-12-02).
var brightnessLevel = [5]float64{0, 0.047, 0.218, 0.531, 1}

// ledGamma: a cor da UI é sRGB (~gama 2,2) e o LED é linear (PWM). Sem converter, um canal "baixo" da UI
// (0x3b = 4% de luz no monitor) vira 23% no LED e suja a cor: o vermelho #ff3b30 saía rosa-branco e o verde
// #34c759 quase branco (relato do usuário, confirmado por foto em 2026-12-06). Mesma curva do brilho.
const ledGamma = 2.2

// scaleRGB converte a cor da UI para a escala do LED e aplica o brilho. Brilho 4 mantém a cor cheia; um canal
// aceso nunca chega a zero (o nível 1 é fraco, não desligado).
func scaleRGB(v flashmap.RGB, bri int) flashmap.RGB {
	f := func(c byte) byte {
		if c == 0 {
			return 0
		}
		out := int(math.Pow(float64(c)/255, ledGamma)*255*brightnessLevel[bri] + 0.5)
		if out < 1 {
			out = 1
		}
		return byte(out)
	}
	return flashmap.RGB{R: f(v.R), G: f(v.G), B: f(v.B)}
}

func keyIDs(size string) []string {
	var ids []string
	for _, blk := range keyboard.For(size) {
		for _, r := range blk {
			for _, k := range r.Keys {
				if !k.Blank {
					ids = append(ids, k.ID)
				}
			}
		}
	}
	return ids
}

// BaseActions devolve, por tecla do formato, a ação que a base (Full) tem na célula dela.
// Teclas sem célula ou com registro fora do catálogo ficam de fora.
func BaseActions(size string) map[string]string {
	km, err := flashmap.DecodeKeyMap(base(baseKeyMap))
	if err != nil {
		panic("base embutida inválida: " + err.Error())
	}
	out := map[string]string{}
	for _, id := range keyIDs(size) {
		cell, ok := keyboard.MatrixCell(size, id)
		if !ok {
			continue
		}
		if a, ok := actions.FromEntry(km.At(cell.Col, cell.Row)); ok {
			out[id] = a.ID
		}
	}
	return out
}

// KeyInfo descreve uma tecla para a UI: se dá para editar, a ação da base e a natural.
type KeyInfo struct {
	Editable bool   `json:"editable"`
	Base     string `json:"base"`
	Natural  string `json:"natural"`
}

// KeyData devolve, por formato e tecla, o que a UI precisa para o keyMap (marca "modificada" etc.).
func KeyData() map[string]map[string]KeyInfo {
	out := map[string]map[string]KeyInfo{}
	for _, size := range keyboard.Sizes {
		base := BaseActions(size)
		m := map[string]KeyInfo{}
		for _, blk := range keyboard.For(size) {
			for _, r := range blk {
				for _, k := range r.Keys {
					if k.Blank {
						continue
					}
					_, editable := keyboard.MatrixCell(size, k.ID)
					nat, _ := actions.Natural(k.ID)
					m[k.ID] = KeyInfo{Editable: editable && base[k.ID] != "", Base: base[k.ID], Natural: nat.ID}
				}
			}
		}
		out[size] = m
	}
	return out
}

// anyCell diz se a tecla tem célula em algum formato (é um remap legítimo, feito em outro layout).
func anyCell(id string) bool {
	for _, size := range keyboard.Sizes {
		if _, ok := keyboard.MatrixCell(size, id); ok {
			return true
		}
	}
	return false
}
