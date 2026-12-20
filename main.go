package main

import (
	"embed"
	"fmt"
	"os"

	"github.com/IagoMonte/K500GUI/internal/hardware"
	"github.com/wailsapp/wails/v2"
	"github.com/wailsapp/wails/v2/pkg/options"
	"github.com/wailsapp/wails/v2/pkg/options/assetserver"
)

//go:embed all:frontend/dist
var assets embed.FS

func main() {
	// Modos elevados (pkexec <este binário> --usb-helper | --install-udev | --remove-udev):
	// rodam sem janela, antes de qualquer coisa do Wails.
	if handled, err := hardware.RunElevatedMode(os.Args); handled {
		if err != nil {
			fmt.Fprintln(os.Stderr, err)
			os.Exit(1)
		}
		return
	}

	// Create an instance of the app structure
	app := NewApp()

	// Create application with options
	err := wails.Run(&options.App{
		Title:     "K500GUI",
		Width:     1024,
		MinWidth:  800,
		MinHeight: 480,
		Height:    768,
		AssetServer: &assetserver.Options{
			Assets: assets,
		},
		BackgroundColour: &options.RGBA{R: 23, G: 25, B: 29, A: 1},
		// Uma janela só: o clique do meio no ícone do serviço de live roda o app de novo, e isso só traz a janela de volta.
		SingleInstanceLock: &options.SingleInstanceLock{
			UniqueId:               "7c1f6a52-3b0e-4d6a-9d57-5b1c2a8e4f10",
			OnSecondInstanceLaunch: func(options.SecondInstanceData) { app.showWindow() },
		},
		OnStartup:     app.startup,
		OnBeforeClose: app.beforeClose,
		OnShutdown:    app.shutdown,
		Bind: []interface{}{
			app,
		},
	})

	if err != nil {
		println("Error:", err.Error())
	}
}
