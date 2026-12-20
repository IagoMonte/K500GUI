package pack

import (
	"bytes"
	"math"
	"os"
	"strings"
	"testing"

	"github.com/IagoMonte/K500GUI/internal/flashmap"
	"github.com/IagoMonte/K500GUI/internal/keyboard"
	"github.com/IagoMonte/K500GUI/internal/profile"
)

func fixture(t *testing.T, name string) []byte {
	t.Helper()
	raw, err := os.ReadFile("../flashmap/testdata/" + name)
	if err != nil {
		t.Fatal(err)
	}
	b, err := flashmap.ParseHex(string(raw))
	if err != nil {
		t.Fatal(err)
	}
	return b
}

// estado com um perfil só, no 60%, sem macros (o exemplo do mockup tem binds)
func state(led profile.LED, km map[string]string) profile.State {
	return profile.State{
		Size:     "60%",
		Profiles: []profile.Profile{{Name: "T", LED: led, Binds: map[string]int{}, KeyMap: km}},
	}
}

func led(mode string, bri, spd int) profile.LED {
	return profile.LED{Mode: mode, Color: "#ff3b30", Bri: bri, Spd: spd, Keys: map[string]string{}}
}

func build(t *testing.T, s profile.State) Packets {
	t.Helper()
	p, err := Build(s, 0)
	if err != nil {
		t.Fatal(err)
	}
	return p
}

// Intenção (teste de ouro): o Full é onda (0b), brilho 4, velocidade 4, sem remap. Gerar esse perfil
// tem de reproduzir os 3 .hex do Full byte a byte: prova que a base e o builder concordam.
func TestOuroPerfilOndaReproduzOFull(t *testing.T) {
	p := build(t, state(led("wave", 4, 4), map[string]string{}))
	for name, got := range map[string][]byte{"KEY_MAP": p.KeyMap, "RGB_COLOR": p.Color, "RGB_EFFECT": p.Effect} {
		if !bytes.Equal(got, fixture(t, "Full_"+name+".hex")) {
			t.Errorf("%s difere do Full", name)
		}
	}
}

// Intenção: velocidade (nibble alto) e claridade (nibble baixo) da UI viram exatamente os nibbles medidos
// (Spd 0..4 -> 0..4, Bri 1..4 -> 1..4) em todos os 27 pares, e nada mais muda.
func TestVelocidadeEClaridadeViramNibbles(t *testing.T) {
	base := fixture(t, "Full_RGB_EFFECT.hex")
	for spd := 0; spd <= 4; spd++ {
		for bri := 1; bri <= 4; bri++ {
			p := build(t, state(led("wave", bri, spd), map[string]string{}))
			e, err := flashmap.DecodeEffect(p.Effect)
			if err != nil {
				t.Fatal(err)
			}
			if s, _ := e.Speed(); s != spd {
				t.Errorf("spd %d virou %d", spd, s)
			}
			if b, _ := e.Brightness(); b != bri {
				t.Errorf("bri %d virou %d", bri, b)
			}
			diff := 0
			for i := range base {
				if base[i] != p.Effect[i] {
					diff++
				}
			}
			if spd == 4 && bri == 4 && diff != 0 {
				t.Errorf("4/4 deveria ser igual à base, %d bytes diferem", diff)
			}
			if diff > 27 {
				t.Errorf("%d bytes mudaram, esperava no máximo 27 (um por par)", diff)
			}
		}
	}
}

// Intenção: cada modo nativo da UI grava o ID de efeito certo no byte 21, em modo nativo (byte 20 = 0),
// e deixa o RGB_COLOR da base intacto (efeitos nativos ignoram a cor).
func TestModosNativosGravamOEfeito(t *testing.T) {
	baseColor := fixture(t, "Full_RGB_COLOR.hex")
	for _, m := range profile.ModeList() {
		if !m.Native {
			continue
		}
		p := build(t, state(led(m.Key, 3, 2), map[string]string{}))
		e, _ := flashmap.DecodeEffect(p.Effect)
		if e.Mode() != flashmap.ModeNative || e.ID() != m.EffectID {
			t.Errorf("%s: modo %d id %#x, queria nativo %#x", m.Key, e.Mode(), e.ID(), m.EffectID)
		}
		if !bytes.Equal(p.Color, baseColor) {
			t.Errorf("%s: o RGB_COLOR da base mudou num efeito nativo", m.Key)
		}
	}
}

// Intenção: no estático o teclado lê a cor por tecla (byte 20 = 1) do slot de cor `06 09 bc 00 40`
// (FORMATO.md). Todas as teclas do formato recebem a cor global; as com cor própria, a delas; o resto fica preto.
func TestEstaticoPintaCadaTecla(t *testing.T) {
	l := led("static", 4, 2) // brilho 4 = cor cheia (o escalonamento tem teste próprio)
	l.Keys = map[string]string{"W": "#00ff00"}
	p := build(t, state(l, map[string]string{}))
	e, _ := flashmap.DecodeEffect(p.Effect)
	if e.Mode() != flashmap.ModeKeyColor {
		t.Fatal("estático tem de usar o modo cor por tecla")
	}
	if !bytes.Equal(p.Color[:5], []byte{0x06, 0x09, 0xbc, 0x00, 0x40}) {
		t.Fatalf("cabeçalho da cor %x, queria 06 09 bc 00 40", p.Color[:5])
	}
	c, err := flashmap.DecodeColor(p.Color)
	if err != nil {
		t.Fatal(err)
	}
	at := func(id string) flashmap.RGB {
		cell, ok := keyboard.LEDCell("60%", id)
		if !ok {
			t.Fatalf("sem célula para %s", id)
		}
		v, _ := c.At(cell.Col, cell.Row)
		return v
	}
	if at("K") != ledLinear(flashmap.RGB{R: 0xff, G: 0x3b, B: 0x30}) {
		t.Errorf("K = %+v, queria a cor global em escala do LED", at("K"))
	}
	if at("W") != (flashmap.RGB{R: 0x00, G: 0xff, B: 0x00}) {
		t.Errorf("W = %+v, queria a cor própria", at("W"))
	}
	if v, _ := c.At(14, 1); v != (flashmap.RGB{}) {
		t.Errorf("célula sem tecla no 60%% deveria ficar preta, está %+v", v)
	}
	if v, _ := c.At(12, 3); v != (flashmap.RGB{}) { // coluna 12 da linha 3 não tem LED
		t.Errorf("(12,3) sem LED deveria ficar preta, está %+v", v)
	}
}

// ledLinear é a referência independente do teste: o LED é linear (PWM) e a cor da UI é sRGB (~gama 2,2).
func ledLinear(v flashmap.RGB) flashmap.RGB {
	f := func(c byte) byte {
		if c == 0 {
			return 0
		}
		out := byte(math.Pow(float64(c)/255, 2.2)*255 + 0.5)
		if out < 1 {
			out = 1
		}
		return out
	}
	return flashmap.RGB{R: f(v.R), G: f(v.G), B: f(v.B)}
}

// Intenção (relato do usuário, 2026-12-06, confirmado por foto): o vermelho da UI (#ff3b30) saía rosa-branco
// no teclado e o verde #34c759 saía quase branco, porque o LED é linear e um canal "baixo" (0x3b = 4% de luz no
// monitor) vira ~23% no LED e suja a cor. Tem de sair vermelho/verde de fato: os canais baixos têm de ficar baixos.
func TestEstaticoCorDaUINaoSujaNoLED(t *testing.T) {
	l := led("static", 4, 2)
	l.Keys = map[string]string{"W": "#ff3b30", "S": "#34c759"}
	p := build(t, state(l, map[string]string{}))
	c, _ := flashmap.DecodeColor(p.Color)
	cell := func(id string) flashmap.RGB {
		ce, _ := keyboard.LEDCell("60%", id)
		v, _ := c.At(ce.Col, ce.Row)
		return v
	}
	if w := cell("W"); w.R != 0xff || w.G > 16 || w.B > 16 {
		t.Errorf("vermelho da UI = %+v: G e B têm de ficar <= 16 para a cor sair vermelha, não rosa", w)
	}
	if s := cell("S"); s.G < s.R*4 || s.G < s.B*4 {
		t.Errorf("verde da UI = %+v: R e B têm de ficar bem abaixo de G (o LED mostrava quase branco)", s)
	}
}

// Intenção: remap muda só o registro da tecla; "W vira Q" grava HID 14 na célula do W.
func TestKeyMapGravaSoOsRegistrosAlterados(t *testing.T) {
	base := fixture(t, "Full_KEY_MAP.hex")
	p := build(t, state(led("wave", 4, 4), map[string]string{"W": "key.Q", "F": "sys.reset"}))
	km, _ := flashmap.DecodeKeyMap(p.KeyMap)
	wc, _ := keyboard.MatrixCell("60%", "W")
	fc, _ := keyboard.MatrixCell("60%", "F")
	if km.At(wc.Col, wc.Row) != (flashmap.Entry{Type: flashmap.TypeHID, Code: 0x14}) {
		t.Errorf("W = %+v, queria HID 14", km.At(wc.Col, wc.Row))
	}
	if km.At(fc.Col, fc.Row) != (flashmap.Entry{Type: 0x0e, Code: 0x05}) {
		t.Errorf("F = %+v, queria RESET 0e 00 00 05", km.At(fc.Col, fc.Row))
	}
	changed := map[int]bool{}
	for i := range base {
		if base[i] != p.KeyMap[i] {
			changed[(i-12)/4] = true
		}
	}
	if len(changed) != 2 {
		t.Errorf("%d registros mudaram, esperava 2", len(changed))
	}
}

func okMacro(name string) profile.Macro {
	return profile.Macro{Name: name, Cycles: 1, Steps: []profile.MacroStep{{Key: "key.A", Wait: 30}, {Key: "key.A", Up: true}}}
}

// Intenção: tecla vinculada à macro N grava `10 00 01 N` na célula dela e as macros vão no pacote DC00,
// cada uma no slot do seu índice; sem isso a tecla dispararia outra macro (ou nenhuma).
func TestVinculoDeMacroGravaRegistroESlot(t *testing.T) {
	s := state(led("wave", 4, 4), map[string]string{})
	s.Macros = []profile.Macro{okMacro("zero"), {Name: "vazia", Cycles: 1}, okMacro("dois")}
	s.Profiles[0].Binds = map[string]int{"Q": 2}
	pk, err := Build(s, 0)
	if err != nil {
		t.Fatal(err)
	}
	km, _ := flashmap.DecodeKeyMap(pk.KeyMap)
	qc, _ := keyboard.MatrixCell("60%", "Q")
	if got := km.At(qc.Col, qc.Row); got != (flashmap.Entry{Type: 0x10, B2: 1, Code: 2}) {
		t.Errorf("Q = %+v, queria 10 00 01 02", got)
	}
	slots, err := flashmap.DecodeMacros(pk.Macro)
	if err != nil || len(slots) != 3 {
		t.Fatalf("slots %+v %v", slots, err)
	}
	if slots[0].Cycles != 1 || slots[1].Cycles != 0 || slots[2].Cycles != 1 {
		t.Errorf("a macro vazia deixa o slot 1 zerado sem deslocar as outras: %+v", slots)
	}
	if err := flashmap.ValidateProfileSetWithMacros(pk.Macro, pk.KeyMap, pk.Color, pk.Effect); err != nil {
		t.Errorf("conjunto recusado pelo guard: %v", err)
	}
}

// Intenção: gravar macro restaura o KEY_MAP de fábrica no teclado; perfil sem vínculo não precisa nem deve
// gastar uma gravação de flash na macro.
func TestPerfilSemVinculoNaoGravaMacro(t *testing.T) {
	s := state(led("wave", 4, 4), map[string]string{})
	s.Macros = []profile.Macro{okMacro("zero")}
	pk, err := Build(s, 0)
	if err != nil || pk.Macro != nil {
		t.Fatalf("Macro = %v, erro %v", pk.Macro != nil, err)
	}
}

// Intenção: vincular uma macro sem passos não pode virar um slot vazio que dispara nada.
func TestVinculoComMacroVaziaFalhaAlto(t *testing.T) {
	s := state(led("wave", 4, 4), map[string]string{})
	s.Macros = []profile.Macro{{Name: "vazia", Cycles: 1}}
	s.Profiles[0].Binds = map[string]int{"Q": 0}
	_, err := Build(s, 0)
	if err == nil || !strings.Contains(err.Error(), "vazia") {
		t.Fatalf("esperava erro citando a macro vazia, veio %v", err)
	}
}

// Intenção: o vínculo vale mais que o remap na mesma tecla (a UI só deixa uma das duas, mas um arquivo
// editado à mão não pode gravar dois registros). Vínculo em OUTRA aba não entra: Aplicar só envia a aba ativa.
func TestVinculoVenceRemapEOutraAbaNaoEntra(t *testing.T) {
	s := state(led("wave", 4, 4), map[string]string{"Q": "key.W"})
	s.Macros = []profile.Macro{okMacro("m")}
	s.Profiles[0].Binds = map[string]int{"Q": 0}
	pk, err := Build(s, 0)
	if err != nil {
		t.Fatal(err)
	}
	km, _ := flashmap.DecodeKeyMap(pk.KeyMap)
	qc, _ := keyboard.MatrixCell("60%", "Q")
	if km.At(qc.Col, qc.Row).Type != 0x10 {
		t.Errorf("Q = %+v, o vínculo devia vencer o remap", km.At(qc.Col, qc.Row))
	}
	s2 := state(led("wave", 4, 4), map[string]string{})
	s2.Macros = []profile.Macro{okMacro("m")}
	s2.Profiles = append(s2.Profiles, profile.Profile{Name: "B", LED: led("off", 1, 0), Binds: map[string]int{"Q": 0}, KeyMap: map[string]string{}})
	pk2, err := Build(s2, 0)
	if err != nil || pk2.Macro != nil {
		t.Fatalf("bind em outra aba não entra: macro=%v erro=%v", pk2.Macro != nil, err)
	}
}

// Intenção: tecla sem célula neste layout (RAlt no 65%) fica de fora, como o remap, sem bloquear o resto;
// se só havia ela, nem a macro é gravada.
func TestVinculoEmTeclaSemCelulaFicaDeFora(t *testing.T) {
	s := state(led("wave", 4, 4), map[string]string{})
	s.Size = "65%"
	s.Macros = []profile.Macro{okMacro("m")}
	s.Profiles[0].Binds = map[string]int{"RAlt": 0}
	pk, err := Build(s, 0)
	if err != nil || pk.Macro != nil {
		t.Fatalf("macro=%v erro=%v", pk.Macro != nil, err)
	}
}

func TestBuildRecusaEstadoInvalidoEindiceRuim(t *testing.T) {
	if _, err := Build(state(led("wave", 9, 4), nil), 0); err == nil {
		t.Error("brilho 9 aceito")
	}
	if _, err := Build(state(led("disco", 3, 3), nil), 0); err == nil {
		t.Error("modo inválido aceito")
	}
	if _, err := Build(state(led("wave", 3, 3), map[string]string{"W": "key.Nada"}), 0); err == nil {
		t.Error("ação inexistente aceita")
	}
	for _, i := range []int{-1, 1, 99} {
		if _, err := Build(state(led("wave", 3, 3), nil), i); err == nil {
			t.Errorf("índice %d aceito", i)
		}
	}
}

// Intenção: o que o builder entrega SEMPRE passa no guard (o Link/exportador recusa o resto):
// todos os modos x velocidades x claridades x formatos, com e sem remap.
func TestSaidaSempreValidaNoGuard(t *testing.T) {
	for _, size := range keyboard.Sizes {
		for _, m := range profile.ModeList() {
			for spd := 0; spd <= 4; spd++ {
				for bri := 1; bri <= 4; bri++ {
					s := state(led(m.Key, bri, spd), map[string]string{"A": "media.mute"})
					s.Size = size
					p, err := Build(s, 0)
					if err != nil {
						t.Fatalf("%s %s %d/%d: %v", size, m.Key, spd, bri, err)
					}
					if err := flashmap.ValidateProfileSet(p.KeyMap, p.Color, p.Effect); err != nil {
						t.Fatalf("%s %s %d/%d: %v", size, m.Key, spd, bri, err)
					}
				}
			}
		}
	}
}

func TestBuildDeterministico(t *testing.T) {
	s := state(led("static", 2, 1), map[string]string{"W": "key.Q"})
	a, b := build(t, s), build(t, s)
	if !bytes.Equal(a.KeyMap, b.KeyMap) || !bytes.Equal(a.Color, b.Color) || !bytes.Equal(a.Effect, b.Effect) {
		t.Fatal("mesma entrada, saídas diferentes")
	}
}

// Intenção: na linha 4 a matriz do KEY_MAP e a LED diferem (slot ISO). O remap de Z tem de ir para a
// célula da MATRIZ (coluna 1), nunca para a da LED (coluna 2), senão a tecla errada muda de função.
func TestRemapNaLinha4UsaACelulaDaMatriz(t *testing.T) {
	p := build(t, state(led("wave", 4, 4), map[string]string{"Z": "key.Q"}))
	km, _ := flashmap.DecodeKeyMap(p.KeyMap)
	if got := km.At(1, 4); got != (flashmap.Entry{Type: flashmap.TypeHID, Code: 0x14}) {
		t.Errorf("matriz (1,4) = %+v, queria HID 14", got)
	}
	base, _ := flashmap.DecodeKeyMap(fixture(t, "Full_KEY_MAP.hex"))
	if km.At(2, 4) != base.At(2, 4) {
		t.Error("a célula (2,4), que é a LED do Z, foi alterada")
	}
}

// Intenção: no modo Estático o teclado IGNORA o brilho do RGB_EFFECT (medido no hardware, 2026-12-02: brilho
// 1, 2 e 4 ficaram iguais). O brilho tem de valer pelas cores gravadas. A escala linear (25/50/75/100%) não
// bastou: o usuário só distinguia o nível 1, então a curva é de gama (degraus perceptualmente iguais).
func TestEstaticoEscalaACorPeloBrilho(t *testing.T) {
	l := led("static", 4, 4)
	l.Color = "#c8a064"
	l.Keys = map[string]string{"W": "#ff0000", "A": "#050000"}
	read := func(bri int) (k, w, a flashmap.RGB) {
		l.Bri = bri
		p := build(t, state(l, map[string]string{}))
		c, _ := flashmap.DecodeColor(p.Color)
		cell := func(id string) flashmap.RGB {
			ce, _ := keyboard.LEDCell("60%", id)
			v, _ := c.At(ce.Col, ce.Row)
			return v
		}
		return cell("K"), cell("W"), cell("A")
	}
	k4, w4, a4 := read(4)
	if k4 != ledLinear(flashmap.RGB{R: 0xc8, G: 0xa0, B: 0x64}) || w4 != (flashmap.RGB{R: 0xff}) || a4 != (flashmap.RGB{R: 1}) {
		t.Fatalf("brilho 4 deve manter a cor cheia (em escala do LED): %+v %+v %+v", k4, w4, a4)
	}
	prev := k4.R
	for _, bri := range []int{3, 2, 1} {
		k, w, a := read(bri)
		if k.R >= prev {
			t.Errorf("brilho %d (R=%d) não é menor que o nível acima (R=%d)", bri, k.R, prev)
		}
		prev = k.R
		if w.G != 0 || w.B != 0 {
			t.Errorf("escala não pode criar cor onde era zero: %+v", w)
		}
		if a.R == 0 {
			t.Errorf("brilho %d apagou uma cor acesa (A: %+v): o nível 1 é fraco, não é desligado", bri, a)
		}
	}
	// curva compressiva: o 2 tem de ser bem mais escuro que o 4 (o linear 50% era indistinguível do cheio)
	if k2, _, _ := read(2); int(k2.R)*100 > 30*int(k4.R) {
		t.Errorf("brilho 2 (R=%d) ainda é claro demais perto do cheio (R=%d)", k2.R, k4.R)
	}
	if k3, _, _ := read(3); int(k3.R)*100 > 65*int(k4.R) {
		t.Errorf("brilho 3 (R=%d) ainda é claro demais perto do cheio (R=%d)", k3.R, k4.R)
	}
}

// Intenção: o brilho só escala o modo Estático. Efeitos nativos ficam com o RGB_COLOR da base (e o brilho
// vai pelo nibble do RGB_EFFECT, que nesses modos funciona).
func TestBrilhoNaoEscalaEfeitoNativo(t *testing.T) {
	base := fixture(t, "Full_RGB_COLOR.hex")
	for bri := 1; bri <= 4; bri++ {
		p := build(t, state(led("wave", bri, 4), map[string]string{}))
		if !bytes.Equal(p.Color, base) {
			t.Fatalf("brilho %d alterou o RGB_COLOR de um efeito nativo", bri)
		}
	}
}
