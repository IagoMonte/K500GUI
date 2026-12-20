package flashmap

import (
	"bytes"
	"encoding/hex"
	"strings"
	"testing"
)

// Slots reais gravados pelo app original do fabricante (captures/*.pcapng, 2026-12-15).
// Servem de ouro: o nosso codec tem de produzir exatamente estes bytes.
const (
	// teste2: 1↓ 250ms, 1↑ 500ms, 2↓ 1500ms, 2↑ 30000ms, 3↓ 1ms, 3↑
	goldTeste2 = "00 01 32 1e 00 03 00 02 83 1e 00 03 00 05 03 1f 00 03 00 0f 83 1f 00 03 01 2c 03 20 83 20"
	// mouse: esquerdo, direito e meio, cada um com 50ms entre apertar e soltar. A captura original traz
	// também um `03 04` (A apertado, nunca solto) entre os cliques que não sabemos explicar (FORMATO.md,
	// "Em aberto"); o teste só cobre os 6 eventos entendidos.
	goldMouse = "00 01 32 f0 83 f0 32 f1 83 f1 32 f2 83 f2"
	// A S D F G H J K, 1ms entre tudo, 62ms entre D↓ e D↑
	goldTeclas = "00 01 03 04 83 04 03 16 83 16 3e 07 83 07 03 09 83 09 03 0a 83 0a 03 0b 83 0b 03 0d 83 0d 03 0e 83 0e"
)

func hx(t *testing.T, s string) []byte {
	t.Helper()
	b, err := hex.DecodeString(strings.ReplaceAll(s, " ", ""))
	if err != nil {
		t.Fatal(err)
	}
	return b
}

func slot128(b []byte) []byte {
	return append(append([]byte(nil), b...), make([]byte, MacroSlotSize-len(b))...)
}

func press(code byte, delay int) MacroEvent { return MacroEvent{Code: code, Delay: delay} }
func release(code byte, delay int) MacroEvent {
	return MacroEvent{Code: code, Release: true, Delay: delay}
}

// Intenção: o teclado só entende o que o app original grava. Se o codec divergir de uma captura
// real por um byte, a macro toca errada (ou trava) no teclado do usuário.
func TestCodecIgualACapturaDoAppOriginal(t *testing.T) {
	cases := []struct {
		name string
		gold string
		slot MacroSlot
	}{
		{"atrasos longos", goldTeste2, MacroSlot{Cycles: 1, Events: []MacroEvent{
			press(0x1e, 250), release(0x1e, 500), press(0x1f, 1500), release(0x1f, 30000), press(0x20, 1), release(0x20, 1)}}},
		{"botões do mouse", goldMouse, MacroSlot{Cycles: 1, Events: []MacroEvent{
			press(0xf0, 50), release(0xf0, 1), press(0xf1, 50), release(0xf1, 1), press(0xf2, 50), release(0xf2, 1)}}},
		{"teclas curtas", goldTeclas, MacroSlot{Cycles: 1, Events: []MacroEvent{
			press(0x04, 1), release(0x04, 1), press(0x16, 1), release(0x16, 1), press(0x07, 62), release(0x07, 1),
			press(0x09, 1), release(0x09, 1), press(0x0a, 1), release(0x0a, 1), press(0x0b, 1), release(0x0b, 1),
			press(0x0d, 1), release(0x0d, 1), press(0x0e, 1), release(0x0e, 1)}}},
	}
	for _, c := range cases {
		got, err := EncodeMacroSlot(c.slot)
		if err != nil {
			t.Fatalf("%s: %v", c.name, err)
		}
		if want := slot128(hx(t, c.gold)); !bytes.Equal(got, want) {
			t.Errorf("%s:\n got %x\nwant %x", c.name, got, want)
		}
	}
}

// Intenção: ler de volta o que o app original gravou dá os mesmos eventos (a UI nunca lê o teclado,
// mas o decodificador prova que entendemos cada byte, não só que sabemos escrever).
func TestDecodificaACapturaDoAppOriginal(t *testing.T) {
	s, err := DecodeMacroSlot(slot128(hx(t, goldTeste2)))
	if err != nil {
		t.Fatal(err)
	}
	if s.Cycles != 1 || len(s.Events) != 6 {
		t.Fatalf("slot = %+v", s)
	}
	// O app grava 1ms como 3 (mínimo do campo); 30000 e 1500 saem exatos.
	wantDelays := []int{250, 503, 1503, 30003, 3, 3}
	for i, e := range s.Events {
		if e.Delay != wantDelays[i] {
			t.Errorf("evento %d: atraso %d, queria %d", i, e.Delay, wantDelays[i])
		}
	}
	if !s.Events[1].Release || s.Events[0].Release {
		t.Errorf("bit de soltar errado: %+v", s.Events[:2])
	}
}

// Intenção: depois de gravar, ler e gravar de novo, os bytes não mudam (o mínimo de 3 não "cresce").
func TestCodecEstavel(t *testing.T) {
	for _, g := range []string{goldTeste2, goldMouse, goldTeclas} {
		a := slot128(hx(t, g))
		s, err := DecodeMacroSlot(a)
		if err != nil {
			t.Fatal(err)
		}
		b, err := EncodeMacroSlot(s)
		if err != nil || !bytes.Equal(a, b) {
			t.Errorf("não é estável: %x -> %x (%v)", a, b, err)
		}
	}
}

// Intenção: o atraso mínimo é 3 e a divisão é "resto + 100 x N", como o app original; um atraso de
// 0 ficaria `00` no byte baixo e o firmware pode tratar como fim da macro.
func TestAtrasoMinimoETresCasas(t *testing.T) {
	cases := []struct {
		delay int
		want  string
	}{
		{0, "03 04"}, {1, "03 04"}, {2, "03 04"}, {3, "03 04"}, {99, "63 04"}, {127, "1b 04 00 03 00 01"},
		{100, "03 04 00 03 00 01"}, {128, "1c 04 00 03 00 01"}, {1000, "03 04 00 03 00 0a"}, {60000, "03 04 00 03 02 58"},
	}
	for _, c := range cases {
		b, err := EncodeMacroSlot(MacroSlot{Cycles: 1, Events: []MacroEvent{press(0x04, c.delay), release(0x04, 1)}})
		if err != nil {
			t.Fatalf("delay %d: %v", c.delay, err)
		}
		if !strings.HasPrefix(hex.EncodeToString(b[2:]), strings.ReplaceAll(c.want, " ", "")) {
			t.Errorf("delay %d: %x, queria começar com %s", c.delay, b[2:12], c.want)
		}
	}
}

func TestCodecRecusa(t *testing.T) {
	ok := []MacroEvent{press(0x04, 5), release(0x04, 5)}
	// 31 pares = 62 eventos = 124 bytes cabem; mais um par passaria do slot e engoliria o terminador.
	many := func(n int) []MacroEvent {
		var ev []MacroEvent
		for i := 0; i < n; i++ {
			ev = append(ev, press(0x04, 5), release(0x04, 5))
		}
		return ev
	}
	bad := []struct {
		name string
		s    MacroSlot
	}{
		{"zero ciclos", MacroSlot{Cycles: 0, Events: ok}},
		{"256 ciclos", MacroSlot{Cycles: 256, Events: ok}},
		{"macro vazia", MacroSlot{Cycles: 1}},
		{"código 00", MacroSlot{Cycles: 1, Events: []MacroEvent{press(0x00, 5), release(0x00, 5)}}},
		{"código 03 (confunde com bloco de atraso)", MacroSlot{Cycles: 1, Events: []MacroEvent{press(0x03, 5), release(0x03, 5)}}},
		{"código fora do NKRO", MacroSlot{Cycles: 1, Events: []MacroEvent{press(0x71, 5), release(0x71, 5)}}},
		{"código f3", MacroSlot{Cycles: 1, Events: []MacroEvent{press(0xf3, 5), release(0xf3, 5)}}},
		{"atraso negativo", MacroSlot{Cycles: 1, Events: []MacroEvent{press(0x04, -1), release(0x04, 5)}}},
		{"atraso acima do limite", MacroSlot{Cycles: 1, Events: []MacroEvent{press(0x04, MaxMacroDelay+1), release(0x04, 5)}}},
		{"tecla presa no fim", MacroSlot{Cycles: 1, Events: []MacroEvent{press(0x04, 5)}}},
		{"soltar sem apertar", MacroSlot{Cycles: 1, Events: []MacroEvent{release(0x04, 5)}}},
		{"cabem 31 pares, não 32", MacroSlot{Cycles: 1, Events: many(32)}},
	}
	for _, c := range bad {
		if _, err := EncodeMacroSlot(c.s); err == nil {
			t.Errorf("%s: devia recusar", c.name)
		}
	}
	if _, err := EncodeMacroSlot(MacroSlot{Cycles: 255, Events: many(31)}); err != nil {
		t.Errorf("31 pares e 255 ciclos devia caber: %v", err)
	}
	// Com atraso longo cada evento custa 6 bytes: o limite é em bytes, não em eventos.
	var longs []MacroEvent
	for i := 0; i < 11; i++ {
		longs = append(longs, press(0x04, 500), release(0x04, 500))
	}
	if _, err := EncodeMacroSlot(MacroSlot{Cycles: 1, Events: longs}); err == nil {
		t.Error("22 eventos com atraso longo (132 bytes) devia recusar")
	}
}

// Intenção: modificadores e mouse valem; aceitar `e0..e7` é a decisão que o teste no hardware ainda
// precisa confirmar (FORMATO.md), mas o codec não pode recusá-los por engano.
func TestCodecAceitaFaixasValidas(t *testing.T) {
	for _, code := range []byte{0x04, 0x1e, 0x65, 0x70, 0xe0, 0xe7, 0xf0, 0xf1, 0xf2} {
		if _, err := EncodeMacroSlot(MacroSlot{Cycles: 1, Events: []MacroEvent{press(code, 5), release(code, 5)}}); err != nil {
			t.Errorf("código %#02x: %v", code, err)
		}
	}
}

// Intenção: o pacote é `06 05 dc 00 40` + 3 zeros + 8 slots de 128; o slot N fica no offset 8+128N
// (o vínculo `10 00 01 NN` da tecla dispara o slot NN). Slot trocado = macro errada na tecla.
func TestPacoteMacrosPosicaoDosSlots(t *testing.T) {
	a := MacroSlot{Cycles: 1, Events: []MacroEvent{press(0x04, 5), release(0x04, 5)}}
	b := MacroSlot{Cycles: 3, Events: []MacroEvent{press(0xf0, 50), release(0xf0, 1)}}
	pkt, err := EncodeMacros([]MacroSlot{a, b})
	if err != nil {
		t.Fatal(err)
	}
	if len(pkt) != PacketSize || !bytes.Equal(pkt[:8], hx(t, "06 05 dc 00 40 00 00 00")) {
		t.Fatalf("cabeçalho/tamanho: %d %x", len(pkt), pkt[:8])
	}
	sa, _ := EncodeMacroSlot(a)
	sb, _ := EncodeMacroSlot(b)
	if !bytes.Equal(pkt[8:136], sa) || !bytes.Equal(pkt[136:264], sb) {
		t.Error("slot 0 ou 1 fora do lugar")
	}
	if !bytes.Equal(pkt[264:], make([]byte, PacketSize-264)) {
		t.Error("slots não usados têm de ser zero")
	}
	back, err := DecodeMacros(pkt)
	if err != nil || len(back) != 2 || back[1].Cycles != 3 {
		t.Fatalf("volta: %+v %v", back, err)
	}
}

func TestPacoteMacrosRecusaMaisDeOitoEVazio(t *testing.T) {
	a := MacroSlot{Cycles: 1, Events: []MacroEvent{press(0x04, 5), release(0x04, 5)}}
	if _, err := EncodeMacros(make([]MacroSlot, 0)); err == nil {
		t.Error("nenhuma macro: não há o que gravar")
	}
	if _, err := EncodeMacros([]MacroSlot{a, a, a, a, a, a, a, a, a}); err == nil {
		t.Error("9 macros: o pacote só tem 8 slots")
	}
	if _, err := EncodeMacros([]MacroSlot{a, {Cycles: 1}}); err == nil {
		t.Error("macro sem eventos (com ciclos) devia recusar")
	}
	if _, err := EncodeMacros([]MacroSlot{{}, {}}); err == nil {
		t.Error("só slots vazios: não há o que gravar")
	}
}

// Intenção: macro nenhuma num índice (ex.: a macro 1 foi esvaziada) deixa o slot zerado, sem deslocar
// as outras: o vínculo da tecla guarda o NÚMERO do slot.
func TestSlotVazioNoMeioMantemOsIndices(t *testing.T) {
	a := MacroSlot{Cycles: 1, Events: []MacroEvent{press(0x04, 5), release(0x04, 5)}}
	pkt, err := EncodeMacros([]MacroSlot{a, {}, a})
	if err != nil {
		t.Fatal(err)
	}
	if !bytes.Equal(pkt[136:264], make([]byte, MacroSlotSize)) {
		t.Error("slot 1 devia estar zerado")
	}
	if err := ValidateMacros(pkt); err != nil {
		t.Errorf("pacote com slot vazio no meio recusado: %v", err)
	}
	back, err := DecodeMacros(pkt)
	if err != nil || len(back) != 3 || back[1].Cycles != 0 || len(back[2].Events) != 2 {
		t.Fatalf("volta: %+v %v", back, err)
	}
}

// Intenção: o modo `01` do cabeçalho repete a macro sem parar (travou o teclado em 2026-12-15). Nenhum
// pacote com modo diferente de 00 pode passar do guard, venha de onde vier.
func TestValidadorRecusaModoQueRepeteParaSempre(t *testing.T) {
	a := MacroSlot{Cycles: 1, Events: []MacroEvent{press(0x04, 5), release(0x04, 5)}}
	pkt, _ := EncodeMacros([]MacroSlot{a})
	if err := ValidateMacros(pkt); err != nil {
		t.Fatalf("pacote bom recusado: %v", err)
	}
	pkt[8] = 0x01
	if err := ValidateMacros(pkt); err == nil {
		t.Error("modo 01 (repete sem parar) devia ser recusado")
	}
}

func TestValidadorRecusaPacoteMalformado(t *testing.T) {
	a := MacroSlot{Cycles: 1, Events: []MacroEvent{press(0x04, 5), release(0x04, 5)}}
	good, _ := EncodeMacros([]MacroSlot{a})
	mut := func(f func(b []byte)) []byte {
		b := append([]byte(nil), good...)
		f(b)
		return b
	}
	cases := map[string][]byte{
		"tamanho":                good[:1031],
		"cabeçalho":              mut(func(b []byte) { b[2] = 0xdd }),
		"byte 5..7 não zero":     mut(func(b []byte) { b[6] = 1 }),
		"lixo depois do fim":     mut(func(b []byte) { b[8+2+4+10] = 0x55 }),
		"evento com código ruim": mut(func(b []byte) { b[8+3] = 0x71 }),
		"bloco de atraso com N zero": mut(func(b []byte) {
			s := b[8 : 8+MacroSlotSize]
			copy(s[2:], []byte{0x03, 0x04, 0x00, 0x03, 0x00})
			for i := 7; i < len(s); i++ {
				s[i] = 0
			}
		}),
		"ciclos zero": mut(func(b []byte) { b[9] = 0 }),
		"slot cheio sem terminador": mut(func(b []byte) {
			for i := 10; i < 8+MacroSlotSize; i += 2 {
				b[i], b[i+1] = 0x05, 0x04 // aperta o mesmo código sem soltar até o fim
			}
		}),
	}
	for name, b := range cases {
		if err := ValidateMacros(b); err == nil {
			t.Errorf("%s: devia recusar", name)
		}
	}
}

// Intenção: o pacote de macro entra pela mesma porta de saída dos perfis, e só se o validador o aprovar.
func TestMacroPassaPeloGuardDeTransferencia(t *testing.T) {
	a := MacroSlot{Cycles: 1, Events: []MacroEvent{press(0x04, 5), release(0x04, 5)}}
	pkt, _ := EncodeMacros([]MacroSlot{a})
	k, err := ValidateProfilePacket(pkt)
	if err != nil || k != KindMacro {
		t.Fatalf("classificado como %v (%v)", k, err)
	}
	if err := CheckTransfer(Transfer{BmRequestType: 0x21, BRequest: 0x09, WValue: 0x0305, WIndex: 1, Data: pkt}); err != nil {
		t.Errorf("macro válida recusada pelo guard: %v", err)
	}
	pkt[8] = 1
	if err := CheckTransfer(Transfer{BmRequestType: 0x21, BRequest: 0x09, WValue: 0x0305, WIndex: 1, Data: pkt}); err == nil {
		t.Error("macro com modo 01 passou pelo guard")
	}
	// Só o endereço DC00 é de macro: o comando 05 em outro endereço (DE00 existe no firmware) fica de fora.
	other, _ := EncodeMacros([]MacroSlot{a})
	other[2] = 0xde
	if _, err := ValidateProfilePacket(other); err == nil {
		t.Error("comando 05 em DE00 não foi validado e deve ser recusado")
	}
}

// Intenção: o perfil com macro grava macro -> KEY_MAP -> RGB_COLOR -> RGB_EFFECT, nessa ordem
// (gravar macro restaura o KEY_MAP de fábrica; se vier depois, apaga os vínculos que ela existe para criar).
func TestConjuntoComMacroExigeAOrdem(t *testing.T) {
	a := MacroSlot{Cycles: 1, Events: []MacroEvent{press(0x04, 5), release(0x04, 5)}}
	m, _ := EncodeMacros([]MacroSlot{a})
	km, c, e := load(t, "Full_KEY_MAP.hex"), load(t, "Full_RGB_COLOR.hex"), load(t, "Full_RGB_EFFECT.hex")
	if err := ValidateProfileSetWithMacros(m, km, c, e); err != nil {
		t.Fatalf("conjunto bom: %v", err)
	}
	if err := ValidateProfileSetWithMacros(km, m, c, e); err == nil {
		t.Error("macro no lugar do KEY_MAP devia recusar")
	}
	if err := ValidateProfileSetWithMacros(nil, km, c, e); err == nil {
		t.Error("macro ausente devia recusar (use ValidateProfileSet para perfil sem macro)")
	}
}

// Intenção: o vínculo `10 00 01 NN` só vale para o slot 0..7; um NN maior dispararia a leitura de
// um endereço fora do bloco de macros.
func TestRegistroDeMacroNoKeyMap(t *testing.T) {
	for nn := byte(0); nn < 8; nn++ {
		if err := (Entry{Type: TypeMacro, B1: 0, B2: 1, Code: nn}).Validate(); err != nil {
			t.Errorf("slot %d recusado: %v", nn, err)
		}
	}
	for _, e := range []Entry{{0x10, 0, 1, 8}, {0x10, 0, 1, 255}, {0x10, 1, 1, 0}, {0x10, 0, 0, 0}, {0x10, 0, 2, 0}, {0x10, 0, 3, 0}, {0x10, 0, 4, 0}} {
		if e.Validate() == nil {
			t.Errorf("%+v devia ser recusado (só `10 00 01 NN` com NN<8 foi confirmado)", e)
		}
	}
}
