// dumpbindings imprime o que os bindings Go entregam ao frontend (layouts + estado inicial).
// Usado pelo teste visual para rodar o frontend num browser comum, sem a janela do Wails.
package main

import (
	"encoding/json"
	"os"

	"github.com/IagoMonte/K500GUI/internal/actions"
	"github.com/IagoMonte/K500GUI/internal/keyboard"
	"github.com/IagoMonte/K500GUI/internal/pack"
	"github.com/IagoMonte/K500GUI/internal/profile"
)

func main() {
	err := json.NewEncoder(os.Stdout).Encode(map[string]any{
		"layouts":   keyboard.All(),
		"initial":   profile.Initial(),
		"sizes":     keyboard.Sizes,
		"modes":     profile.ModeList(),
		"actions":   actions.Catalog(),
		"keyData":   pack.KeyData(),
		"codes":     actions.BrowserCodes(),
		"macroKeys": profile.MacroKeys(),
	})
	if err != nil {
		panic(err)
	}
}
