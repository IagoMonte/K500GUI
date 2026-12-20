package main

import (
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/IagoMonte/K500GUI/internal/actions"
	"github.com/IagoMonte/K500GUI/internal/flashmap"
	"github.com/IagoMonte/K500GUI/internal/pack"
	"github.com/IagoMonte/K500GUI/internal/profile"
)

// O frontend desenha só o que o Go entrega: sem os 4 formatos o seletor de layout ficaria vazio.
func TestLayoutsExposesAllFormats(t *testing.T) {
	l := NewApp().Layouts()
	for _, size := range []string{"60%", "65%", "70%", "100%"} {
		if len(l[size]) == 0 {
			t.Errorf("formato %s ausente", size)
		}
	}
}

// Aplicar um estado inválido ao teclado gravaria bytes fora da faixa: tem de falhar alto e não guardar nada.
func TestApplyRejectsInvalidStateAndKeepsPrevious(t *testing.T) {
	a := testApp(t)
	bad := a.InitialState()
	bad.Profiles[0].LED.Bri = 9
	if _, err := a.Apply(bad, 0); err == nil {
		t.Fatal("estado inválido deveria ser recusado")
	}
	if a.Applied().Profiles[0].LED.Bri == 9 {
		t.Error("estado inválido não pode ficar guardado como aplicado")
	}
}

func TestApplyStoresValidState(t *testing.T) {
	a := testApp(t)
	s := a.InitialState()
	s.Size = "100%"
	if _, err := a.Apply(s, 0); err != nil {
		t.Fatal(err)
	}
	if a.Applied().Size != "100%" {
		t.Error("estado válido deve ficar guardado como aplicado")
	}
}

// O seletor de layout é segmentado e a ordem é a do mockup (60 · 65 · 70 · 100).
// Um map JSON não preserva ordem (viria alfabética: 100% primeiro), então o Go entrega a ordem.
func TestSizesKeepsSelectorOrder(t *testing.T) {
	got := NewApp().Sizes()
	want := []string{"60%", "65%", "70%", "100%"}
	if len(got) != len(want) {
		t.Fatalf("got %v, want %v", got, want)
	}
	for i := range want {
		if got[i] != want[i] {
			t.Fatalf("got %v, want %v", got, want)
		}
	}
}

// A UI monta o seletor de modo de LED só com o que o Go entrega: uma lista fixa no HTML
// poderia oferecer um modo que o teclado não tem.
func TestModesExposesEveryNativeEffect(t *testing.T) {
	m := NewApp().Modes()
	if len(m) != 22 { // 21 efeitos nativos (00..14) + estático
		t.Fatalf("%d modos, queria 22", len(m))
	}
}

func testApp(t *testing.T) *App { return newAppWithRoot(t.TempDir()) }

func readFile(t *testing.T, p string) []byte {
	t.Helper()
	raw, err := os.ReadFile(p)
	if err != nil {
		t.Fatal(err)
	}
	b, err := flashmap.ParseHex(string(raw))
	if err != nil {
		t.Fatal(err)
	}
	return b
}

// Intenção: o Aplicar gera os 3 .hex do perfil da ABA ATIVA, idênticos ao que o builder entrega,
// e só então o estado vira "aplicado".
func TestApplyGeraOsTresHexDoPerfilAtivo(t *testing.T) {
	a := testApp(t)
	s := a.InitialState()
	s.Profiles[0].LED = ledOf(s, 0, "wave", 4, 4)
	s.Profiles[0].KeyMap = map[string]string{"W": "key.Q"}
	dir, err := a.Apply(s, 0)
	if err != nil {
		t.Fatal(err)
	}
	want, err := pack.Build(s, 0)
	if err != nil {
		t.Fatal(err)
	}
	for name, b := range map[string][]byte{"KEY_MAP.hex": want.KeyMap, "RGB_COLOR.hex": want.Color, "RGB_EFFECT.hex": want.Effect} {
		if got := readFile(t, filepath.Join(dir, name)); string(got) != string(b) {
			t.Errorf("%s difere do pacote do builder", name)
		}
	}
	if a.Applied().Profiles[0].KeyMap["W"] != "key.Q" {
		t.Error("estado aplicado deveria ter o remap")
	}
}

// Intenção: o Aplicar de um perfil com macro escreve os 4 pacotes (MACROS.hex junto) e só marca como
// aplicado depois; o perfil sem macro não deixa MACROS.hex velho na pasta de exportação.
func TestApplyExportaMacroQuandoHaVinculo(t *testing.T) {
	a := testApp(t)
	s := a.InitialState() // aba 1 ("Jogos") tem binds de macro
	dir, err := a.Apply(s, 1)
	if err != nil {
		t.Fatal(err)
	}
	got := readFile(t, filepath.Join(dir, "MACROS.hex"))
	if len(got) == 0 {
		t.Fatal("MACROS.hex não foi escrito")
	}
	s.Profiles[1].Binds = map[string]int{}
	dir, err = a.Apply(s, 1)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := os.Stat(filepath.Join(dir, "MACROS.hex")); err == nil {
		t.Error("MACROS.hex velho ficou na pasta de um perfil sem macro")
	}
}

// Intenção: o nome do perfil vem do usuário; nunca pode escapar da pasta de exportação.
func TestApplyNomeDoPerfilNaoEscapaDaPasta(t *testing.T) {
	a := testApp(t)
	s := a.InitialState()
	s.Profiles[0].Name = "../../etc/x"
	dir, err := a.Apply(s, 0)
	if err != nil {
		t.Fatal(err)
	}
	rel, err := filepath.Rel(a.exportRoot, dir)
	if err != nil || strings.HasPrefix(rel, "..") || strings.Contains(rel, string(filepath.Separator)) {
		t.Fatalf("diretório %q escapou de %q (rel %q)", dir, a.exportRoot, rel)
	}
}

func TestApplyFalhaDeEscritaNaoMarcaComoAplicado(t *testing.T) {
	root := filepath.Join(t.TempDir(), "arquivo")
	if err := os.WriteFile(root, []byte("x"), 0o644); err != nil { // a "pasta" é um arquivo
		t.Fatal(err)
	}
	a := newAppWithRoot(root)
	s := a.InitialState()
	s.Profiles[0].KeyMap = map[string]string{"W": "key.Q"}
	if _, err := a.Apply(s, 0); err == nil {
		t.Fatal("deveria falhar ao escrever")
	}
	if a.Applied().Profiles[0].KeyMap["W"] == "key.Q" {
		t.Error("falha de escrita não pode marcar como aplicado")
	}
}

func TestApplyIndiceInvalido(t *testing.T) {
	a := testApp(t)
	for _, i := range []int{-1, 3, 9} {
		if _, err := a.Apply(a.InitialState(), i); err == nil {
			t.Errorf("índice %d aceito", i)
		}
	}
}

func ledOf(s profile.State, i int, mode string, bri, spd int) profile.LED {
	l := s.Profiles[i].LED
	l.Mode, l.Bri, l.Spd = mode, bri, spd
	return l
}

// A UI não conhece a matriz nem o KEY_MAP: pergunta ao Go, por tecla, se é editável, qual ação a base
// (Full) tem e qual é a natural. Com isso decide sozinha a marca "modificada" e o que desativar.
func TestKeyDataPorTecla(t *testing.T) {
	d := NewApp().KeyData()
	q := d["60%"]["Q"]
	if !q.Editable || q.Base != "key.Q" || q.Natural != "key.Q" {
		t.Errorf("Q = %+v", q)
	}
	// o teclado do usuário: setas no lugar de RShift, Menu, RCtrl e RAlt; Esc no lugar do acento grave
	for id, base := range map[string]string{"RShift": "key.Up", "Menu": "key.Down", "RCtrl": "key.Right", "RAlt": "key.Left", "`": "key.Esc"} {
		k := d["60%"][id]
		if !k.Editable || k.Base != base || k.Base == k.Natural {
			t.Errorf("%s = %+v, queria base %s diferente da natural", id, k, base)
		}
	}
	if k := d["65%"]["RAlt"]; k.Editable {
		t.Errorf("RAlt no 65%% não tem célula, não pode ser editável: %+v", k)
	}
	if k := d["100%"]["Ins"]; k.Editable {
		t.Errorf("Ins sem célula não pode ser editável: %+v", k)
	}
	for _, size := range []string{"60%", "65%", "70%", "100%"} {
		if len(d[size]) == 0 {
			t.Errorf("sem dados para %s", size)
		}
	}
}

func TestActionsExposesCatalog(t *testing.T) {
	acts := NewApp().Actions()
	if len(acts) != len(actions.Catalog()) || len(acts) < 100 {
		t.Fatalf("%d ações expostas, catálogo tem %d", len(acts), len(actions.Catalog()))
	}
}

func TestApplyDevolveOCaminhoParaAUI(t *testing.T) {
	a := testApp(t)
	dir, err := a.Apply(a.InitialState(), 0)
	if err != nil || !strings.HasPrefix(dir, a.exportRoot) {
		t.Fatalf("dir=%q err=%v", dir, err)
	}
}

// Intenção: a UI mostra o tamanho e o erro da macro enquanto o usuário edita, com o mesmo critério do Aplicar.
func TestCheckMacro(t *testing.T) {
	a := testApp(t)
	ok := profile.Macro{Name: "m", Cycles: 1, Steps: []profile.MacroStep{{Key: "key.A", Wait: 10}, {Key: "key.A", Up: true}}}
	if c := a.CheckMacro(ok); c.Error != "" || c.Bytes != 4 || c.Max != profile.MaxMacroBytes {
		t.Errorf("macro boa: %+v", c)
	}
	bad := ok
	bad.Steps = []profile.MacroStep{{Key: "key.A", Wait: 10}}
	if c := a.CheckMacro(bad); c.Error == "" {
		t.Error("tecla presa devia dar erro")
	}
	if c := a.CheckMacro(profile.Macro{Name: "vazia", Cycles: 1}); c.Error != "" || c.Bytes != 0 {
		t.Errorf("macro vazia é válida enquanto não vinculada: %+v", c)
	}
}
