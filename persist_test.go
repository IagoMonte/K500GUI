package main

import (
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/IagoMonte/K500GUI/internal/profile"
)

func load(t *testing.T, root string) Boot {
	t.Helper()
	b, err := newAppWithRoot(root).LoadSession()
	if err != nil {
		t.Fatal(err)
	}
	return b
}

func exists(path string) bool { _, err := os.Stat(path); return err == nil }

func names(ps []profile.Profile) string {
	var n []string
	for _, p := range ps {
		n = append(n, p.Name)
	}
	return strings.Join(n, ",")
}

// Primeira execução: os perfis de exemplo ganham pasta e a galeria já vem com os examples/.
func TestPrimeiraExecucaoCriaPastasEGaleria(t *testing.T) {
	root := t.TempDir()
	b := load(t, root)
	if names(b.Profiles) != "Perfil 1,Jogos,Trabalho" || b.Warning != "" || b.Draft != nil {
		t.Fatalf("boot: %s aviso=%q", names(b.Profiles), b.Warning)
	}
	if !exists(filepath.Join(root, "Profiles", "Perfil 1", "profile.json")) || !exists(filepath.Join(root, "Profiles", "Perfil 1", "KEY_MAP.hex")) {
		t.Error("perfil de exemplo sem pasta com estado e .hex")
	}
	g, err := newAppWithRoot(root).Gallery()
	if err != nil || len(g) != 6 {
		t.Errorf("galeria: %d itens, erro %v", len(g), err)
	}
}

// O que não foi salvo não pode se perder ao fechar, e não pode virar "salvo" sozinho.
func TestRascunhoVoltaSemAlterarOPerfilSalvo(t *testing.T) {
	root := t.TempDir()
	a := newAppWithRoot(root)
	b, _ := a.LoadSession()
	draft := b.Profiles[1]
	draft.LED.Color = "#123456"
	s := Session{Size: "65%", Tab: "Jogos", Order: []string{"Trabalho", "Jogos", "Perfil 1"}, Macros: b.Macros, Draft: &draft, LiveText: "{meio digitado"}
	if err := a.SaveSession(1, s); err != nil {
		t.Fatal(err)
	}
	got := load(t, root)
	if got.Draft == nil || got.Draft.LED.Color != "#123456" {
		t.Fatalf("rascunho perdido: %+v", got.Draft)
	}
	if got.Profiles[1].Name != "Jogos" || got.Profiles[1].LED.Color != "#0a84ff" {
		t.Errorf("o salvo mudou sem Salvar: %+v", got.Profiles[1])
	}
	if got.Size != "65%" || got.Tab != "Jogos" || got.LiveText != "{meio digitado" || names(got.Profiles) != "Trabalho,Jogos,Perfil 1" {
		t.Errorf("sessão não voltou: %+v", got)
	}
}

// As chamadas da UI podem chegar fora de ordem: uma foto antiga não pode apagar a nova.
func TestSessaoAntigaNaoSobrescreveANova(t *testing.T) {
	root := t.TempDir()
	a := newAppWithRoot(root)
	if err := a.SaveSession(2, Session{LiveText: "novo"}); err != nil {
		t.Fatal(err)
	}
	if err := a.SaveSession(1, Session{LiveText: "velho"}); err != nil {
		t.Fatal(err)
	}
	if got := load(t, root).LiveText; got != "novo" {
		t.Errorf("ficou %q", got)
	}
}

func TestSalvarPerfilNovoERecusarNomeRepetido(t *testing.T) {
	root := t.TempDir()
	a := newAppWithRoot(root)
	b, _ := a.LoadSession()
	p := b.Profiles[0]
	p.Name = "Novo"
	if _, err := a.SaveProfile("60%", p, b.Macros, true); err != nil {
		t.Fatal(err)
	}
	p.LED.Color = "#000001"
	if _, err := a.SaveProfile("60%", p, b.Macros, true); err == nil {
		t.Error("criar por cima de um perfil existente apagaria o antigo")
	}
	if got := load(t, root).Profiles; got[len(got)-1].LED.Color == "#000001" {
		t.Error("o perfil antigo foi alterado")
	}
}

// Perfil que não vira .hex (aqui, vinculado a uma macro sem passos) tem de ser salvo mesmo assim, sem deixar
// .hex velho que não é o dele.
func TestPerfilQueNaoViraHexSalvaSemHexVelho(t *testing.T) {
	root := t.TempDir()
	a := newAppWithRoot(root)
	b, _ := a.LoadSession()
	p := b.Profiles[0]
	b.Macros[0].Steps = []profile.MacroStep{}
	p.Binds = map[string]int{"Q": 0}
	warn, err := a.SaveProfile("60%", p, b.Macros, false)
	if err != nil || warn == "" {
		t.Fatalf("aviso=%q erro=%v", warn, err)
	}
	dir := filepath.Join(root, "Profiles", "Perfil 1")
	if exists(filepath.Join(dir, "KEY_MAP.hex")) {
		t.Error("ficou o .hex antigo")
	}
	if load(t, root).Profiles[0].Binds["Q"] != 0 || !exists(filepath.Join(dir, "profile.json")) {
		t.Error("o estado do perfil se perdeu")
	}
}

// Intenção: o perfil salvo com macro guarda o MACROS.hex ao lado dos outros 3, para o usuário poder
// reaplicar a pasta inteira com as ferramentas de linha de comando; sem macro não sobra um velho.
func TestPerfilComMacroSalvaOMacrosHex(t *testing.T) {
	root := t.TempDir()
	a := newAppWithRoot(root)
	b, _ := a.LoadSession()
	p := b.Profiles[0]
	p.Binds = map[string]int{"Q": 0}
	if warn, err := a.SaveProfile("60%", p, b.Macros, false); err != nil || warn != "" {
		t.Fatalf("aviso=%q erro=%v", warn, err)
	}
	dir := filepath.Join(root, "Profiles", "Perfil 1")
	if !exists(filepath.Join(dir, "MACROS.hex")) {
		t.Error("faltou o MACROS.hex")
	}
	p.Binds = map[string]int{}
	if _, err := a.SaveProfile("60%", p, b.Macros, false); err != nil {
		t.Fatal(err)
	}
	if exists(filepath.Join(dir, "MACROS.hex")) {
		t.Error("ficou o MACROS.hex de antes do desvínculo")
	}
}

func TestSalvarRecusaValorForaDaFaixa(t *testing.T) {
	a := testApp(t)
	b, _ := a.LoadSession()
	p := b.Profiles[0]
	p.LED.Bri = 9
	if _, err := a.SaveProfile("60%", p, b.Macros, false); err == nil {
		t.Error("salvou brilho inválido")
	}
}

func TestRenomearRenomeiaAPasta(t *testing.T) {
	root := t.TempDir()
	a := newAppWithRoot(root)
	load(t, root)
	if err := a.RenameProfile("Perfil 1", "Jogos"); err == nil {
		t.Fatal("nome repetido deveria ser recusado")
	}
	if err := a.RenameProfile("Perfil 1", "../Fora"); err != nil {
		t.Fatal(err)
	}
	if exists(filepath.Join(root, "Profiles", "Perfil 1")) || !exists(filepath.Join(root, "Profiles", "Fora", "profile.json")) {
		t.Error("a pasta não acompanhou o nome (ou saiu de Profiles)")
	}
	if got := load(t, root).Profiles; !strings.Contains(names(got), "../Fora") {
		t.Errorf("nome não mudou: %s", names(got))
	}
}

// Arquivo estragado é a única cópia do usuário: avisa e não apaga.
func TestArquivosRuinsSaoPreservadosEAvisados(t *testing.T) {
	root := t.TempDir()
	load(t, root)
	bad := filepath.Join(root, "Profiles", "Jogos", "profile.json")
	os.WriteFile(bad, []byte("{quebrado"), 0o600)
	os.WriteFile(filepath.Join(root, "state.json"), []byte("{outro"), 0o600)
	b := load(t, root)
	if !strings.Contains(b.Warning, "Jogos") || !strings.Contains(b.Warning, "state.json.invalido") {
		t.Errorf("aviso: %q", b.Warning)
	}
	if got, _ := os.ReadFile(bad); string(got) != "{quebrado" {
		t.Error("o perfil estragado foi mexido")
	}
	if got, _ := os.ReadFile(filepath.Join(root, "state.json.invalido")); string(got) != "{outro" {
		t.Error("o state.json original se perdeu")
	}
}

// open devolve o texto salvo na galeria ("" se não existe).
func open(a *App, file string) string {
	data, _ := os.ReadFile(filepath.Join(a.galleryDir, file+".k5live"))
	return string(data)
}

func liveText(name, code string) string {
	return `{"format":"k500gui-livemode","version":1,"name":"` + name + `","layers":[{"type":"formula","code":"` + code + `"}]}`
}

func TestSalvarListarEAbrirAnimacao(t *testing.T) {
	a := testApp(t)
	text := liveText("Água viva", "return [0,0,255];")
	file, err := a.LiveSave(text, "", false)
	if err != nil {
		t.Fatal(err)
	}
	list, err := a.Gallery()
	if err != nil || len(list) != 1 || list[0].File != "Água viva" || list[0].Text != text || file != "Água viva" {
		t.Fatalf("lista %v, arquivo %q, erro %v", list, file, err)
	}
	if got := open(a, file); got != text {
		t.Errorf("abriu %q", got)
	}
}

// Salvar por cima de uma animação existente apaga trabalho: só com pedido explícito.
func TestSalvarNaoSobrescreveSemPedir(t *testing.T) {
	a := testApp(t)
	old, new := liveText("onda", "return [1,1,1];"), liveText("onda", "return [2,2,2];")
	if _, err := a.LiveSave(old, "", false); err != nil {
		t.Fatal(err)
	}
	if _, err := a.LiveSave(new, "", false); err == nil || !strings.Contains(err.Error(), "já existe") {
		t.Fatalf("deveria recusar: %v", err)
	}
	if got := open(a, "onda"); got != old {
		t.Error("o arquivo antigo mudou")
	}
	if _, err := a.LiveSave(new, "", true); err != nil {
		t.Fatal(err)
	}
	if got := open(a, "onda"); got != new {
		t.Error("com overwrite deveria substituir")
	}
}

// O nome vem de um arquivo que pode ser de terceiros: nunca pode virar caminho.
func TestNomeNuncaSaiDaPasta(t *testing.T) {
	a := testApp(t)
	file, err := a.LiveSave(liveText("../../fora", "return 0;"), "", false)
	if err != nil {
		t.Fatal(err)
	}
	if strings.ContainsAny(file, "/.") {
		t.Errorf("nome perigoso: %q", file)
	}
	if _, err := os.Stat(filepath.Join(a.galleryDir, file+".k5live")); err != nil {
		t.Error("deveria estar dentro da pasta de live:", err)
	}
}

func TestSalvarRecusaOQueNaoEAnimacao(t *testing.T) {
	a := testApp(t)
	for _, text := range []string{"{quebrado", `{"format":"outro","name":"x"}`, liveText("", "return 0;"), liveText("???", "return 0;")} {
		if _, err := a.LiveSave(text, "", false); err == nil {
			t.Errorf("salvou %q", text)
		}
	}
	if list, err := a.Gallery(); err != nil || len(list) != 0 {
		t.Errorf("lista %v erro %v", list, err)
	}
}

// Apagar é definitivo: só a pasta daquele perfil pode sumir, e ele não pode voltar ao reabrir.
func TestApagarPerfilRemoveSoAPastaDele(t *testing.T) {
	root := t.TempDir()
	a := newAppWithRoot(root)
	load(t, root)
	// "Jogos?" cai na mesma pasta que "Jogos", mas não é o mesmo perfil.
	for _, bad := range []string{"Jogos?", "..", "", "não existe"} {
		if err := a.DeleteProfile(bad); err == nil {
			t.Errorf("apagou %q", bad)
		}
	}
	if err := a.DeleteProfile("Jogos"); err != nil {
		t.Fatal(err)
	}
	if got := names(load(t, root).Profiles); got != "Perfil 1,Trabalho" {
		t.Errorf("ficou %s", got)
	}
}
