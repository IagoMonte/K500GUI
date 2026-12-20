package pack

import (
	"testing"

	"github.com/IagoMonte/K500GUI/internal/keyboard"
	"github.com/IagoMonte/K500GUI/internal/profile"
)

// A UI só deixa remapear o que o Aplicar consegue gravar: editável exige célula na matriz e ação conhecida na base.
func TestKeyDataSoMarcaEditavelOQueDaParaGravar(t *testing.T) {
	data := KeyData()
	for _, size := range keyboard.Sizes {
		base := BaseActions(size)
		if len(data[size]) != len(keyIDs(size)) {
			t.Fatalf("%s: %d teclas descritas, o layout tem %d", size, len(data[size]), len(keyIDs(size)))
		}
		editable := 0
		for id, k := range data[size] {
			_, cell := keyboard.MatrixCell(size, id)
			if k.Editable != (cell && base[id] != "") {
				t.Errorf("%s/%s: editável=%v, célula=%v, base=%q", size, id, k.Editable, cell, base[id])
			}
			if k.Base != base[id] {
				t.Errorf("%s/%s: base %q, BaseActions diz %q", size, id, k.Base, base[id])
			}
			if k.Editable {
				editable++
			}
		}
		if editable == 0 {
			t.Fatalf("%s: nenhuma tecla editável", size)
		}
	}
	if q := data["60%"]["Q"]; !q.Editable || q.Natural == "" {
		t.Fatalf("Q no 60%%: %+v", q)
	}
}

func TestAnyCellDistingueTeclaDeOutroLayoutDeTeclaInexistente(t *testing.T) {
	if !anyCell("Q") {
		t.Fatal("Q tem célula")
	}
	if anyCell("nao-existe") {
		t.Fatal("tecla inventada não tem célula")
	}
}

// Cor mal formada (perfil editado à mão) tem de recusar o Aplicar, nunca virar uma cor qualquer na flash.
func TestCorMalFormadaRecusaOPerfil(t *testing.T) {
	for _, bad := range []string{"", "#fff", "ff3b30f", "#gg0000", "#ff3b30ff"} {
		if _, err := parseRGB(bad); err == nil {
			t.Errorf("aceitou %q", bad)
		}
		global := led("static", 4, 2)
		global.Color = bad
		if _, err := staticColor("60%", profile.Profile{LED: global}); err == nil {
			t.Errorf("cor global %q virou pacote", bad)
		}
		own := led("static", 4, 2)
		own.Keys = map[string]string{"Q": bad}
		if _, err := staticColor("60%", profile.Profile{LED: own}); err == nil {
			t.Errorf("cor de tecla %q virou pacote", bad)
		}
	}
}

func TestBaseEmbutidaCorrompidaParaNaHora(t *testing.T) {
	defer func() {
		if recover() == nil {
			t.Fatal("hex inválido não parou")
		}
	}()
	base("zz")
}
