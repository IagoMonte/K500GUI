package actions

import (
	"os"
	"testing"

	"github.com/IagoMonte/K500GUI/internal/flashmap"
)

func fullKeyMap(t *testing.T) []byte {
	t.Helper()
	raw, err := os.ReadFile("../flashmap/testdata/Full_KEY_MAP.hex")
	if err != nil {
		t.Fatal(err)
	}
	b, err := flashmap.ParseHex(string(raw))
	if err != nil {
		t.Fatal(err)
	}
	return b
}
