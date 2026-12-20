package hardware

import (
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
)

const (
	// 70- : uaccess só vale se a regra rodar antes de 73-seat-late.rules.
	UdevRuleName = "70-k500gui.rules"
	udevRulesDir = "/etc/udev/rules.d"

	flagInstallUdev = "--install-udev"
	flagRemoveUdev  = "--remove-udev"
)

// UdevRule é o texto exato gravado em /etc/udev/rules.d. Libera só o 258a:0049, só para o
// usuário da sessão ativa (uaccess). Nada de MODE/GROUP abertos.
func UdevRule() string {
	return `# K500GUI: acesso do usuário da sessão ao teclado K500-B61 (258a:0049)
SUBSYSTEM=="usb", ENV{DEVTYPE}=="usb_device", ATTR{idVendor}=="258a", ATTR{idProduct}=="0049", TAG+="uaccess"
`
}

// RuleInfo é o que a UI mostra ao usuário antes de pedir a senha.
type RuleInfo struct {
	Path    string
	Content string
}

func UdevRuleInfo() RuleInfo {
	return RuleInfo{Path: filepath.Join(udevRulesDir, UdevRuleName), Content: UdevRule()}
}

type runFunc func(name string, args ...string) error

func realRun(name string, args ...string) error {
	out, err := exec.Command(name, args...).CombinedOutput()
	if err != nil {
		return fmt.Errorf("%s: %w: %s", name, err, out)
	}
	return nil
}

func reloadUdev(run runFunc) error {
	if err := run("udevadm", "control", "--reload"); err != nil {
		return err
	}
	return run("udevadm", "trigger", "--subsystem-match=usb", "--attr-match=idVendor=258a", "--attr-match=idProduct=0049")
}

func installUdevRule(dir string, run runFunc) error {
	path := filepath.Join(dir, UdevRuleName)
	if err := os.WriteFile(path, []byte(UdevRule()), 0o644); err != nil {
		return err
	}
	if err := os.Chmod(path, 0o644); err != nil { // WriteFile respeita umask e arquivo pré-existente
		return err
	}
	return reloadUdev(run)
}

func removeUdevRule(dir string, run runFunc) error {
	if err := os.Remove(filepath.Join(dir, UdevRuleName)); err != nil && !os.IsNotExist(err) {
		return err
	}
	return reloadUdev(run)
}

// InstallUdevRuleMain / RemoveUdevRuleMain rodam já como root (via pkexec). O conteúdo vem da
// constante do binário, nunca de argumento.
func InstallUdevRuleMain() error { return installUdevRule(udevRulesDir, realRun) }
func RemoveUdevRuleMain() error  { return removeUdevRule(udevRulesDir, realRun) }

// pkexecRun roda este binário elevado com uma flag e espera terminar.
func pkexecRun(flag string) error {
	self, err := os.Executable()
	if err != nil {
		return err
	}
	args := elevatedArgs(self, flag)
	if args == nil {
		return fmt.Errorf("caminho do executável não é absoluto: %q", self)
	}
	if err := exec.Command("pkexec", args...).Run(); err != nil {
		if isElevationDenied(err) {
			return ErrElevationDenied
		}
		return err
	}
	return nil
}

// InstallUdevRule pede a senha e instala a regra permanente. Só chamar após o usuário confirmar.
func InstallUdevRule() error { return pkexecRun(flagInstallUdev) }

// RemoveUdevRule pede a senha e remove a regra.
func RemoveUdevRule() error { return pkexecRun(flagRemoveUdev) }

// RunElevatedMode despacha as flags de elevação. Devolve (tratou, erro). main() chama isto
// antes de iniciar o Wails.
func RunElevatedMode(args []string) (bool, error) {
	if len(args) < 2 {
		return false, nil
	}
	switch args[1] {
	case flagUSBHelper:
		return true, HelperMain()
	case flagInstallUdev:
		return true, InstallUdevRuleMain()
	case flagRemoveUdev:
		return true, RemoveUdevRuleMain()
	}
	return false, nil
}
