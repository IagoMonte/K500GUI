package main

import (
	"context"
	"testing"
	"time"

	"github.com/IagoMonte/K500GUI/internal/flashmap"
	"github.com/IagoMonte/K500GUI/internal/hardware"
	"github.com/IagoMonte/K500GUI/internal/profile"
)

// gatedTransport segura cada pacote até o teste liberar: dá para fechar a janela no meio da gravação.
type gatedTransport struct {
	entered chan struct{}
	release chan struct{}
	got     int
}

func (g *gatedTransport) Control(flashmap.Transfer) error {
	g.entered <- struct{}{}
	<-g.release
	g.got++
	return nil
}

// Fechar entre o 1º e o 3º pacote deixaria a flash com um perfil misturado: a janela fica até o último.
func TestJanelaNaoFechaEnquantoOTecladoGrava(t *testing.T) {
	g := &gatedTransport{entered: make(chan struct{}), release: make(chan struct{})}
	a := newAppWithRoot(t.TempDir())
	a.usb = newUSBSession(usbDeps{
		newDirect: func() hardware.Transport { return g },
		wait:      func(time.Duration) {},
		now:       time.Now,
	})
	ctx := context.Background()
	done := make(chan error, 1)
	go func() {
		_, err := a.Apply(profile.Initial(), 0)
		done <- err
	}()
	for packet := 1; packet <= 3; packet++ {
		select {
		case <-g.entered:
		case err := <-done:
			t.Fatalf("Apply terminou antes do pacote %d: %v", packet, err)
		case <-time.After(5 * time.Second):
			t.Fatalf("pacote %d não chegou", packet)
		}
		if !a.beforeClose(ctx) {
			t.Fatalf("fechou com o pacote %d em andamento", packet)
		}
		g.release <- struct{}{}
	}
	if err := <-done; err != nil {
		t.Fatal(err)
	}
	if g.got != 3 {
		t.Fatalf("%d pacotes", g.got)
	}
	if a.beforeClose(ctx) {
		t.Fatal("segurou a janela depois de terminar")
	}
}
