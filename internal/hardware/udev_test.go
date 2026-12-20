package hardware

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

// A regra libera SÓ este teclado e SÓ para o usuário da sessão ativa (uaccess).
// MODE/GROUP abertos dariam acesso ao USB a qualquer processo ou usuário.
func TestUdevRuleSoLiberaOTecladoViaUaccess(t *testing.T) {
	r := UdevRule()
	for _, must := range []string{`ATTR{idVendor}=="258a"`, `ATTR{idProduct}=="0049"`, `TAG+="uaccess"`} {
		if !strings.Contains(r, must) {
			t.Errorf("regra sem %s:\n%s", must, r)
		}
	}
	for _, never := range []string{"MODE", "GROUP", "OWNER", "RUN"} {
		if strings.Contains(r, never) {
			t.Errorf("regra não pode conter %s:\n%s", never, r)
		}
	}
}

// uaccess só vale se a regra rodar antes de 73-seat-late.rules: o nome precisa começar com 70.
func TestUdevRuleFileFicaAntesDoSeatLate(t *testing.T) {
	if !strings.HasPrefix(UdevRuleName, "70-") || !strings.HasSuffix(UdevRuleName, ".rules") {
		t.Fatalf("nome %q", UdevRuleName)
	}
}

type runner struct{ calls [][]string }

func (r *runner) run(name string, args ...string) error {
	r.calls = append(r.calls, append([]string{name}, args...))
	return nil
}

func TestInstallUdevRuleGravaOArquivoERecarregaORegras(t *testing.T) {
	dir := t.TempDir()
	r := &runner{}
	if err := installUdevRule(dir, r.run); err != nil {
		t.Fatal(err)
	}
	got, err := os.ReadFile(filepath.Join(dir, UdevRuleName))
	if err != nil || string(got) != UdevRule() {
		t.Fatalf("arquivo: %v %q", err, got)
	}
	st, _ := os.Stat(filepath.Join(dir, UdevRuleName))
	if st.Mode().Perm() != 0o644 {
		t.Errorf("modo %v, queria 0644 (regra não pode ser gravável por outros)", st.Mode().Perm())
	}
	if len(r.calls) < 2 || r.calls[0][0] != "udevadm" || r.calls[0][1] != "control" || r.calls[1][1] != "trigger" {
		t.Fatalf("recarga: %v", r.calls)
	}
}

func TestRemoveUdevRuleApagaSoNossoArquivo(t *testing.T) {
	dir := t.TempDir()
	outro := filepath.Join(dir, "99-outro.rules")
	_ = os.WriteFile(outro, []byte("x"), 0o644)
	r := &runner{}
	if err := installUdevRule(dir, r.run); err != nil {
		t.Fatal(err)
	}
	if err := removeUdevRule(dir, r.run); err != nil {
		t.Fatal(err)
	}
	if _, err := os.Stat(filepath.Join(dir, UdevRuleName)); !os.IsNotExist(err) {
		t.Error("regra não foi removida")
	}
	if _, err := os.Stat(outro); err != nil {
		t.Error("removeu arquivo que não é nosso")
	}
	if err := removeUdevRule(dir, r.run); err != nil {
		t.Errorf("remover duas vezes não pode falhar: %v", err)
	}
}

// A UI mostra a regra ao usuário antes de pedir a senha: o texto exibido tem de ser o que será gravado.
func TestUdevRuleInfoMostraOTextoEOCaminhoReais(t *testing.T) {
	i := UdevRuleInfo()
	if i.Content != UdevRule() || i.Path != "/etc/udev/rules.d/"+UdevRuleName {
		t.Fatalf("%+v", i)
	}
}
