package main

import (
	"encoding/json"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

// Regressões dos achados do agente adversarial (2026-12-07). O número é o do incrementalPlan.md.

// (1) Um perfil estragado com rascunho pendente não pode derrubar o carregamento nem ser sobrescrito.
func TestRascunhoDePerfilEstragadoNaoDerrubaOBoot(t *testing.T) {
	root := t.TempDir()
	a := newAppWithRoot(root)
	b, _ := a.LoadSession()
	draft := b.Profiles[1]
	draft.LED.Color = "#123456"
	if err := a.SaveSession(1, Session{Size: "60%", Tab: "Jogos", Draft: &draft}); err != nil {
		t.Fatal(err)
	}
	bad := filepath.Join(root, "Profiles", "Jogos", "profile.json")
	os.WriteFile(bad, []byte("{quebrado"), 0o600)
	got := load(t, root)
	if data, _ := os.ReadFile(bad); string(data) != "{quebrado" {
		t.Error("o arquivo estragado foi sobrescrito")
	}
	found := false
	for _, p := range got.Profiles {
		found = found || p.LED.Color == "#123456"
	}
	if !found || got.Warning == "" {
		t.Errorf("o rascunho se perdeu: %s aviso=%q", names(got.Profiles), got.Warning)
	}
}

// (2) Pasta copiada à mão: cada aba tem de salvar e apagar a SUA pasta.
func TestPastaCopiadaViraOutroPerfil(t *testing.T) {
	root := t.TempDir()
	a := newAppWithRoot(root)
	load(t, root)
	data, _ := os.ReadFile(filepath.Join(root, "Profiles", "Jogos", "profile.json"))
	for _, dir := range []string{"Jogos copia", "Jogos (1)"} {
		os.MkdirAll(filepath.Join(root, "Profiles", dir), 0o700)
		os.WriteFile(filepath.Join(root, "Profiles", dir, "profile.json"), data, 0o600)
	}
	b := load(t, root)
	seen := map[string]bool{}
	for _, p := range b.Profiles {
		if seen[p.Name] {
			t.Fatalf("duas abas com o mesmo nome: %s", names(b.Profiles))
		}
		seen[p.Name] = true
	}
	for _, p := range b.Profiles {
		if p.Name != "Jogos" && strings.HasPrefix(p.Name, "Jogos") {
			if err := a.DeleteProfile(p.Name); err != nil {
				t.Errorf("não apaga a cópia %q: %v", p.Name, err)
			}
		}
	}
	if !exists(filepath.Join(root, "Profiles", "Jogos", "profile.json")) {
		t.Error("apagar a cópia levou o original")
	}
}

// (3) Remap feito em layouts diferentes continua salvável, e a sessão volta inteira.
func TestRemapEmDoisLayoutsSalvaEReabre(t *testing.T) {
	root := t.TempDir()
	a := newAppWithRoot(root)
	b, _ := a.LoadSession()
	p := b.Profiles[0]
	p.KeyMap = map[string]string{"RAlt": "key.A", "Num7": "key.B"}
	if _, err := a.SaveProfile("100%", p, b.Macros, false); err != nil {
		t.Fatal(err)
	}
	a.SaveSession(1, Session{Size: "100%", Draft: &p, LiveText: "meu texto"})
	got := load(t, root)
	if got.Warning != "" || got.LiveText != "meu texto" || got.Draft == nil {
		t.Errorf("sessão perdida: %q", got.Warning)
	}
}

// (3) Rascunho inválido não leva junto o resto da sessão, e um .invalido anterior não é sobrescrito.
func TestRascunhoInvalidoPreservaORestoDaSessao(t *testing.T) {
	root := t.TempDir()
	load(t, root)
	body := `{"version":1,"session":{"size":"65%","liveText":"fica","draft":{"name":"Jogos","led":{"mode":"static","color":"#fff","bri":99}}}}`
	for i := 0; i < 2; i++ {
		os.WriteFile(filepath.Join(root, "state.json"), []byte(body), 0o600)
		if got := load(t, root); got.LiveText != "fica" || got.Size != "65%" || got.Draft != nil || got.Warning == "" {
			t.Fatalf("%+v", got)
		}
	}
	if m, _ := filepath.Glob(filepath.Join(root, "state.json.invalido*")); len(m) != 2 {
		t.Errorf("cópias preservadas: %v", m)
	}
}

// (6) Salvar a animação aberta grava no arquivo dela; um nome igual a outro (mesmo com caixa diferente) pede confirmação.
func TestGaleriaSalvaNoArquivoAberto(t *testing.T) {
	a := testApp(t)
	if _, err := a.LiveSave(liveText("lava", "return 1;"), "", false); err != nil {
		t.Fatal(err)
	}
	if _, err := a.LiveSave(liveText("Lava", "return 2;"), "", false); err == nil {
		t.Error("criou Lava ao lado de lava sem perguntar")
	}
	if file, err := a.LiveSave(liveText("Lava", "return 3;"), "lava", true); err != nil || file != "lava" {
		t.Errorf("file=%q err=%v", file, err)
	}
	if g, _ := a.Gallery(); len(g) != 1 {
		t.Errorf("galeria: %d", len(g))
	}
	if _, err := a.LiveSave(liveText("x", "return 1;"), "../fora", true); err == nil {
		t.Error("gravou fora da galeria")
	}
}

// (8) Aplicar um perfil não pode falhar por causa de outro, nem por tecla que o layout atual não tem.
func TestAplicarSoOlhaOPerfilAtivo(t *testing.T) {
	a := testApp(t)
	s := a.InitialState()
	s.Profiles[0].KeyMap = map[string]string{"F1": "key.A"}
	if _, err := a.Apply(s, 2); err != nil {
		t.Errorf("remap de outro perfil bloqueou: %v", err)
	}
	if _, err := a.Apply(s, 0); err != nil {
		t.Errorf("tecla fora do layout bloqueou o próprio perfil: %v", err)
	}
}

// (10) Animação de teclado inteiro tem de ir ao teclado nos formatos com tecla sem célula.
func TestLiveAcendeTodasAsTeclasDeCadaFormato(t *testing.T) {
	a := testApp(t)
	a.live = &fakeLive{log: &[]string{}}
	for size, keys := range a.KeyData() {
		f := map[string][3]int{}
		for id := range keys {
			f[id] = [3]int{255, 255, 255}
		}
		if err := a.LiveSend(size, 30, []map[string][3]int{f}); err != nil {
			t.Errorf("%s: %v", size, err)
		}
	}
}

// (12) Fechar a janela no meio da gravação deixaria a flash pela metade.
func TestNaoFechaDuranteAGravacao(t *testing.T) {
	a := testApp(t)
	a.usb = &usbSession{}
	if a.beforeClose(nil) {
		t.Error("sem gravação deve fechar")
	}
	a.usb.writing.Add(1)
	if !a.beforeClose(nil) {
		t.Error("fechou gravando")
	}
}

// (16) Macro sem passos num arquivo editado à mão não pode deixar a UI sem teclado.
func TestMacroSemPassosViraListaVazia(t *testing.T) {
	root := t.TempDir()
	load(t, root)
	os.WriteFile(filepath.Join(root, "state.json"), []byte(`{"version":1,"session":{"macros":[{"name":"x"}]}}`), 0o600)
	if m := load(t, root).Macros; len(m) != 1 || m[0].Steps == nil {
		t.Errorf("%+v", m)
	}
}

// RAlt tem célula no 60% e não nos outros: o remap fica de fora lá, sem bloquear.
func TestRemapDeTeclaSemCelulaNoLayoutNaoBloqueia(t *testing.T) {
	a := testApp(t)
	s := a.InitialState()
	s.Profiles[0].KeyMap = map[string]string{"RAlt": "key.A"}
	for _, size := range []string{"65%", "70%", "100%"} {
		s.Size = size
		if _, err := a.Apply(s, 0); err != nil {
			t.Errorf("%s: %v", size, err)
		}
	}
}

func TestVinculoParaMacroInexistenteNaoSomeComOPerfil(t *testing.T) {
	root := t.TempDir()
	load(t, root)
	os.WriteFile(filepath.Join(root, "state.json"), []byte(`{"version":1,"session":{"macros":[]}}`), 0o600)
	b := load(t, root)
	if names(b.Profiles) != "Perfil 1,Jogos,Trabalho" && !strings.Contains(names(b.Profiles), "Jogos") {
		t.Errorf("o Jogos sumiu: %s", names(b.Profiles))
	}
	if b.Warning == "" {
		t.Error("deveria avisar do vínculo descartado")
	}
}

// Blindagem (2026-12-19): ação que o catálogo não conhece é área não decifrada. Um perfil que a carrega
// não vai ao teclado nem fica por aí: ao abrir o app a pasta é apagada e o aviso diz a tecla e a ação.
// Perfil estragado por outro motivo (JSON quebrado, cor ruim) continua preservado em disco.
func TestPerfilComAcaoDesconhecidaEApagadoNoBoot(t *testing.T) {
	root := t.TempDir()
	load(t, root)
	path := filepath.Join(root, "Profiles", "Jogos", "profile.json")
	data, _ := os.ReadFile(path)
	var p map[string]any
	if err := json.Unmarshal(data, &p); err != nil {
		t.Fatal(err)
	}
	p["keyMap"] = map[string]string{"A": "registro-03-vendor"}
	data, _ = json.Marshal(p)
	os.WriteFile(path, data, 0o600)

	got := load(t, root)
	if _, err := os.Stat(filepath.Join(root, "Profiles", "Jogos")); !os.IsNotExist(err) {
		t.Error("a pasta do perfil com ação desconhecida continua em disco")
	}
	for _, q := range got.Profiles {
		if q.Name == "Jogos" {
			t.Error("o perfil com ação desconhecida foi carregado")
		}
	}
	for _, want := range []string{"Jogos", "A", "registro-03-vendor", "apagado"} {
		if !strings.Contains(got.Warning, want) {
			t.Errorf("o aviso %q não diz %q", got.Warning, want)
		}
	}
}

func TestPerfilComCorRuimNaoEApagado(t *testing.T) {
	root := t.TempDir()
	load(t, root)
	path := filepath.Join(root, "Profiles", "Jogos", "profile.json")
	data, _ := os.ReadFile(path)
	var p map[string]any
	json.Unmarshal(data, &p)
	p["led"].(map[string]any)["color"] = "azul"
	data, _ = json.Marshal(p)
	os.WriteFile(path, data, 0o600)
	load(t, root)
	if _, err := os.Stat(path); err != nil {
		t.Errorf("só ação desconhecida apaga; o perfil com cor ruim sumiu: %v", err)
	}
}
