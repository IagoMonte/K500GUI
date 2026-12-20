package main

import (
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"strings"

	"github.com/IagoMonte/K500GUI/internal/livesvc"
	"github.com/IagoMonte/K500GUI/internal/pack"
)

// liveService é o serviço de live (k500live) visto pelo app; nos testes é um falso.
type liveService interface {
	Ensure() error
	Send(path string) error
	Stop() error
	Status() (livesvc.Status, error)
}

// newLiveService aponta para o k500live ao lado do executável do app. O comando de reabrir o app (clique do meio na
// bandeja) é o próprio executável.
func newLiveService() liveService {
	exe, err := os.Executable()
	if err != nil {
		exe = "K500GUI"
	}
	bin, err := livesvc.FindBinary(filepath.Dir(exe))
	if err != nil {
		bin = filepath.Join(filepath.Dir(exe), "k500live") // o Ensure vai falhar dizendo que caminho tentou
	}
	return &livesvc.Service{Socket: livesvc.DefaultSocket(), Binary: bin, AppCmd: shellQuote(exe)}
}

// shellQuote embrulha um caminho para o `sh -c` do serviço: aspas simples, e a aspa simples do caminho vira '\”.
func shellQuote(s string) string { return "'" + strings.ReplaceAll(s, "'", `'\''`) + "'" }

// LiveSend traduz os quadros (cor sRGB por tecla, como o preview mostra) para o teclado e manda o serviço tocar em loop.
// O serviço é iniciado se ainda não estiver de pé. Sem permissão no USB, conduz o usuário pelo mesmo modal do Aplicar.
func (a *App) LiveSend(size string, fps int, frames []map[string][3]int) error {
	if a.live == nil {
		return errors.New("o serviço de live não está configurado")
	}
	lf := make([]pack.LiveFrame, len(frames))
	for i, f := range frames {
		lf[i] = pack.LiveFrame{}
		for id, c := range f {
			for _, v := range c {
				if v < 0 || v > 255 {
					return fmt.Errorf("quadro %d, tecla %q: canal %d fora de 0..255", i, id, v)
				}
			}
			lf[i][id] = pack.RGB{R: byte(c[0]), G: byte(c[1]), B: byte(c[2])}
		}
	}
	data, err := pack.EncodeLiveFrames(size, fps, lf)
	if err != nil {
		return err
	}
	path, err := a.writeLiveFile(data)
	if err != nil {
		return err
	}
	if err := a.live.Ensure(); err != nil {
		return err
	}
	err = a.live.Send(path)
	if !livesvc.IsPermission(err) || a.usb == nil {
		return err
	}
	if err := a.usb.grantPermission(); err != nil {
		return err
	}
	// O udev aplica a permissão de forma assíncrona; sem permissão nada foi enviado, então repetir é seguro.
	for i := 0; i < reopenAttempts; i++ {
		if err = a.live.Send(path); !livesvc.IsPermission(err) {
			return err
		}
		a.usb.deps.wait(reopenWait)
	}
	return fmt.Errorf("o live roda fora do app e precisa da regra udev permanente (\"Só desta vez\" não vale para ele): %w", err)
}

// writeLiveFile grava o .k5frames atual, o último enviado ao teclado.
func (a *App) writeLiveFile(data []byte) (string, error) {
	path := filepath.Join(a.liveDir, "current.k5frames")
	return path, writeAtomic(path, data)
}

// LiveStop para o live e solta o teclado. Sem serviço não há o que parar.
func (a *App) LiveStop() error {
	if a.live == nil {
		return nil
	}
	return a.live.Stop()
}

// LiveStatus é o estado do serviço para a UI (inclusive o que mudou pela bandeja). Sem serviço: Running=false.
func (a *App) LiveStatus() livesvc.Status {
	if a.live == nil {
		return livesvc.Status{}
	}
	st, err := a.live.Status()
	if err != nil {
		return livesvc.Status{Running: true, State: "error", Error: err.Error()}
	}
	return st
}
