//go:build linux

package hardware

import (
	"errors"
	"os"
	"testing"
)

// Só abre o teclado (detach + claim) e fecha: não envia nada. Roda com K500_HW=1 e o teclado plugado.
// Sem permissão o resultado correto é ErrPermission (é o que dispara o fluxo de permissão na UI).
func TestHardwareAbreTeclado(t *testing.T) {
	if os.Getenv("K500_HW") != "1" {
		t.Skip("defina K500_HW=1 com o teclado plugado")
	}
	h, err := openLibusbHandle()
	switch {
	case err == nil:
		t.Log("aberto com sucesso")
		_ = h.Close()
	case errors.Is(err, ErrPermission):
		t.Logf("sem permissão (esperado sem regra udev): %v", err)
	default:
		t.Fatalf("erro inesperado: %v", err)
	}
}
