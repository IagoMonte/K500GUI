package pack

import (
	"bytes"
	"math"
	"testing"

	"github.com/IagoMonte/K500GUI/internal/keyboard"
)

// cellOffset é onde fica a tripla da célula (coluna, linha) no pacote ao vivo (firmware/FORMATO.md: 4 + 3*(6*c + r)).
func cellOffset(col, row int) int { return 4 + 3*(6*col+row) }

func packet(t *testing.T, f LiveFrame) []byte {
	t.Helper()
	p, err := LivePacket("60%", f)
	if err != nil {
		t.Fatal(err)
	}
	return p
}

// Intenção: o pacote é o que o teclado espera no Report ID 8: 382 bytes, ID 8 no início e o cabeçalho de 3 bytes zerado.
func TestLivePacketTemOFormatoDoReportID8(t *testing.T) {
	p := packet(t, LiveFrame{})
	if len(p) != LivePacketSize || p[0] != 8 || !bytes.Equal(p[1:4], []byte{0, 0, 0}) {
		t.Fatalf("pacote fora do formato: len=%d cabeçalho=% x", len(p), p[:4])
	}
	if !bytes.Equal(p[4:], make([]byte, LivePacketSize-4)) {
		t.Fatal("quadro vazio devia ser todo preto (tecla ausente = apagada)")
	}
}

// Intenção: o LED é linear e a cor da UI é sRGB. Sem a gama, um cinza médio da tela acenderia o LED com o dobro da luz que se vê.
func TestLivePacketAplicaGamaNaCorDaUI(t *testing.T) {
	for _, c := range []struct{ in, want byte }{{0, 0}, {255, 255}, {128, 56}, {1, 0}} {
		p := packet(t, LiveFrame{"`": {R: c.in, G: c.in, B: c.in}})
		o := cellOffset(0, 1)
		if p[o] != c.want || p[o+1] != c.want || p[o+2] != c.want {
			t.Errorf("entrada %d: saída %d,%d,%d, esperado %d", c.in, p[o], p[o+1], p[o+2], c.want)
		}
	}
	// Dependência da fórmula, não só dos valores acima: 64 (25% da tela) vira ~4,8% de luz.
	p := packet(t, LiveFrame{"`": {R: 64}})
	if want := byte(math.Round(math.Pow(64.0/255, 2.2) * 255)); p[cellOffset(0, 1)] != want {
		t.Errorf("R=64 -> %d, esperado %d", p[cellOffset(0, 1)], want)
	}
}

// Intenção: cada tecla acende a célula certa. a tecla "`" (ESC, id "`") é a coluna 0, linha 1 (bytes 7-9). Na linha 4 o quadro ao vivo NÃO tem o
// slot ISO do RGB_COLOR: o Z fica na coluna 1, uma coluna antes de onde o perfil gravado o põe (hardware, FORMATO.md).
func TestLivePacketUsaOMapaDeCelulasDoQuadroAoVivo(t *testing.T) {
	p := packet(t, LiveFrame{"`": {R: 255}, "Z": {G: 255}})
	if p[7] != 255 || p[8] != 0 {
		t.Errorf("ESC (id `) devia estar nos bytes 7-9: % x", p[7:10])
	}
	if p[cellOffset(1, 4)+1] != 255 {
		t.Errorf("Z devia estar na célula (1,4), byte %d", cellOffset(1, 4)+1)
	}
	if p[cellOffset(2, 4)+1] != 0 {
		t.Error("Z apareceu na célula (2,4): isso é o mapa do RGB_COLOR, com o slot ISO")
	}
}

// Intenção: a célula (0,0) nunca é escrita (medido no teclado: ela estraga o quadro). No 70% e no 100% é onde está o F1:
// uma animação que acende tudo não pode falhar por isso nem escrever ali; o F1 só fica apagado.
func TestLivePacketNuncaEscreveACelula00(t *testing.T) {
	for _, size := range []string{"60%", "100%"} {
		f := LiveFrame{}
		for _, id := range keyIDs(size) {
			if _, ok := keyboard.MatrixCell(size, id); ok { // há teclas sem célula (Ins, ScrLk...): não acendem
				f[id] = RGB{R: 255, G: 255, B: 255}
			}
		}
		p, err := LivePacket(size, f)
		if err != nil {
			t.Fatalf("%s: %v", size, err)
		}
		if !bytes.Equal(p[4:7], []byte{0, 0, 0}) {
			t.Errorf("%s: célula (0,0) escrita: % x", size, p[4:7])
		}
	}
	if p, _ := LivePacket("100%", LiveFrame{"F1": {R: 255}}); p[4] != 0 {
		t.Error("F1 do 100% escreveu na célula (0,0)")
	}
}

// Intenção: erro alto. Uma tecla que o teclado não tem e que pede luz é um bug de quem gerou o quadro; apagada, é inofensiva.
func TestLivePacketTeclaInexistenteAcesaDaErro(t *testing.T) {
	if _, err := LivePacket("60%", LiveFrame{"NAO_EXISTE": {R: 9}}); err == nil {
		t.Error("tecla desconhecida acesa devia dar erro")
	}
	if _, err := LivePacket("60%", LiveFrame{"NAO_EXISTE": {}}); err != nil {
		t.Errorf("tecla desconhecida apagada devia ser ignorada: %v", err)
	}
}

// Intenção: o arquivo que o app grava é exatamente o que o serviço lê: mesmos quadros, mesma taxa, e o que está estragado
// é recusado (um arquivo truncado tocaria lixo no teclado).
func TestLiveFramesIdaEVolta(t *testing.T) {
	data, err := EncodeLiveFrames("60%", 30, []LiveFrame{{"`": {R: 255}}, {"Z": {B: 255}}, {}})
	if err != nil {
		t.Fatal(err)
	}
	fps, pk, err := DecodeLiveFrames(data)
	if err != nil || fps != 30 || len(pk) != 3 {
		t.Fatalf("fps=%d quadros=%d err=%v", fps, len(pk), err)
	}
	if !bytes.Equal(pk[0], packet(t, LiveFrame{"`": {R: 255}})) || !bytes.Equal(pk[1], packet(t, LiveFrame{"Z": {B: 255}})) {
		t.Error("os pacotes lidos diferem dos gerados")
	}
	for name, bad := range map[string][]byte{
		"curto":         data[:5],
		"magic errado":  append([]byte("XXXX"), data[4:]...),
		"truncado":      data[:len(data)-1],
		"sobra no fim":  append(append([]byte{}, data...), 0),
		"versão futura": append(append([]byte{}, data[:4]...), append([]byte{99}, data[5:]...)...),
	} {
		if _, _, err := DecodeLiveFrames(bad); err == nil {
			t.Errorf("%s: devia ser recusado", name)
		}
	}
}

func TestLiveFramesRecusaTaxaEContagemInvalidas(t *testing.T) {
	one := []LiveFrame{{}}
	for _, fps := range []int{0, -1, 241} {
		if _, err := EncodeLiveFrames("60%", fps, one); err == nil {
			t.Errorf("fps %d devia ser recusado", fps)
		}
	}
	if _, err := EncodeLiveFrames("60%", 30, nil); err == nil {
		t.Error("zero quadros devia ser recusado")
	}
	if _, err := EncodeLiveFrames("60%", 30, make([]LiveFrame, MaxLiveFrames+1)); err == nil {
		t.Error("mais que o limite de quadros devia ser recusado")
	}
}

// Intenção: o .k5frames é lido de disco, então pode ter sido mexido. Cada quadro passa pela mesma regra do envio
// (ValidateLiveFrame): cabeçalho do ID 8 e célula (0,0) em zero.
func TestDecodeLiveFramesRecusaQuadroForaDaRegraDoEnvio(t *testing.T) {
	data, err := EncodeLiveFrames("60%", 10, []LiveFrame{{}, {}})
	if err != nil {
		t.Fatal(err)
	}
	for _, off := range []int{1, 3, 4, 6} {
		bad := append([]byte(nil), data...)
		bad[framesHeader+LivePacketSize+off] = 1
		if _, _, err := DecodeLiveFrames(bad); err == nil {
			t.Errorf("quadro 1 com o byte %d diferente de zero foi aceito", off)
		}
	}
	bad := append([]byte(nil), data...)
	bad[framesHeader] = 7
	if _, _, err := DecodeLiveFrames(bad); err == nil {
		t.Error("quadro sem o ID 8 foi aceito")
	}
}
