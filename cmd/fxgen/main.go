// fxgen: ferramenta de pesquisa da fidelidade dos efeitos (scripts/fidelity). Não faz parte do app.
//
//	fxgen profile <dir> <modo> <spd> <bri>   escreve os 3 .hex de um perfil de efeito (sem enviar ao teclado)
//	fxgen layout                             JSON do layout 60% (blocos/linhas/teclas)
//	fxgen keys                               JSON das teclas do 60% com X (em unidades) e linha
//	fxgen cells                              JSON tecla -> célula de LED (RGB_COLOR) do 60%
package main

import (
	"encoding/json"
	"fmt"
	"os"
	"strconv"

	"github.com/IagoMonte/K500GUI/internal/hardware"
	"github.com/IagoMonte/K500GUI/internal/keyboard"
	"github.com/IagoMonte/K500GUI/internal/pack"
	"github.com/IagoMonte/K500GUI/internal/profile"
)

func fail(err error) {
	fmt.Fprintln(os.Stderr, err)
	os.Exit(1)
}

func main() {
	if len(os.Args) < 2 {
		fail(fmt.Errorf("uso: fxgen profile|layout|keys|cells (ver cabeçalho)"))
	}
	switch os.Args[1] {
	case "profile":
		if len(os.Args) != 6 {
			fail(fmt.Errorf("uso: fxgen profile <dir> <modo> <spd> <bri>"))
		}
		spd, err1 := strconv.Atoi(os.Args[4])
		bri, err2 := strconv.Atoi(os.Args[5])
		if err1 != nil || err2 != nil {
			fail(fmt.Errorf("spd e bri têm de ser inteiros"))
		}
		led := profile.LED{Mode: os.Args[3], Color: "#ff0000", Bri: bri, Spd: spd, Keys: map[string]string{}}
		s := profile.State{Size: "60%", Profiles: []profile.Profile{{Name: "Fx", LED: led, Binds: map[string]int{}, KeyMap: map[string]string{}}}}
		p, err := pack.Build(s, 0)
		if err != nil {
			fail(err)
		}
		if _, err = hardware.ExportProfile(os.Args[2], p.KeyMap, p.Color, p.Effect); err != nil {
			fail(err)
		}
	case "layout":
		json.NewEncoder(os.Stdout).Encode(keyboard.For("60%"))
	case "keys":
		type K struct {
			ID  string
			X   float64
			Row int
		}
		var out []K
		for _, b := range keyboard.For("60%") {
			for ri, r := range b {
				x := 0.0
				for _, k := range r.Keys {
					if !k.Blank {
						out = append(out, K{k.ID, x + k.W/2, ri})
					}
					x += k.W
				}
			}
		}
		json.NewEncoder(os.Stdout).Encode(out)
	case "cells":
		out := map[string][2]int{}
		for _, b := range keyboard.For("60%") {
			for _, r := range b {
				for _, k := range r.Keys {
					if c, ok := keyboard.LEDCell("60%", k.ID); ok && !k.Blank {
						out[k.ID] = [2]int{c.Col, c.Row}
					}
				}
			}
		}
		json.NewEncoder(os.Stdout).Encode(out)
	default:
		fail(fmt.Errorf("subcomando %q desconhecido", os.Args[1]))
	}
}
