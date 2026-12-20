// k5frames converte quadros (JSON) em um .k5frames. Ferramenta de bancada: o app faz o mesmo pelo binding do Wails.
//
//	k5frames TAMANHO FPS < quadros.json > saida.k5frames
//
// quadros.json = lista de quadros, cada um {"idDaTecla":[r,g,b]} em sRGB (a saída de renderFrames em livemode.js).
package main

import (
	"encoding/json"
	"fmt"
	"os"
	"strconv"

	"github.com/IagoMonte/K500GUI/internal/pack"
)

func main() {
	if len(os.Args) != 3 {
		fmt.Fprintln(os.Stderr, "uso: k5frames TAMANHO FPS < quadros.json > saida.k5frames")
		os.Exit(64)
	}
	fps, err := strconv.Atoi(os.Args[2])
	if err != nil {
		fmt.Fprintln(os.Stderr, "fps:", err)
		os.Exit(64)
	}
	var raw []map[string][3]int
	if err := json.NewDecoder(os.Stdin).Decode(&raw); err != nil {
		fmt.Fprintln(os.Stderr, "json:", err)
		os.Exit(1)
	}
	frames := make([]pack.LiveFrame, len(raw))
	for i, f := range raw {
		frames[i] = pack.LiveFrame{}
		for id, c := range f {
			for _, v := range c {
				if v < 0 || v > 255 {
					fmt.Fprintf(os.Stderr, "quadro %d tecla %q: canal %d fora de 0..255\n", i, id, v)
					os.Exit(1)
				}
			}
			frames[i][id] = pack.RGB{R: byte(c[0]), G: byte(c[1]), B: byte(c[2])}
		}
	}
	data, err := pack.EncodeLiveFrames(os.Args[1], fps, frames)
	if err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
	os.Stdout.Write(data)
}
