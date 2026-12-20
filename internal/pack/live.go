package pack

import (
	"encoding/binary"
	"errors"
	"fmt"
	"math"
	"slices"

	"github.com/IagoMonte/K500GUI/internal/flashmap"
	"github.com/IagoMonte/K500GUI/internal/keyboard"
)

// Quadro ao vivo (Report ID 8, só RAM) e o arquivo .k5frames que o serviço de tray toca em loop.
// Formato do pacote e achados no teclado: firmware/FORMATO.md. Formato do arquivo: livemode.md.

type RGB = flashmap.RGB

// LiveFrame é um quadro: cor sRGB (a da UI) por id de tecla. Tecla ausente = apagada.
type LiveFrame map[string]RGB

const (
	LivePacketSize = 382 // ID 8 + 3 bytes de cabeçalho (zeros) + 126 triplas R,G,B (21 colunas x 6 linhas)
	MaxLiveFrames  = 18000
	MaxLiveFPS     = 240

	framesMagic   = "K5FR"
	framesVersion = 1
	framesHeader  = 12 // magic(4) versão(1) reservado(1) fps(2) quadros(4), little-endian
)

// linear converte um canal sRGB da UI para o PWM do LED (gama 2,2). Sem piso: zero continua apagado, para que um
// fade até o preto chegue mesmo ao preto (o piso de 1 do perfil gravado vale para brilho, não para animação).
func linear(c byte) byte { return byte(math.Pow(float64(c)/255, ledGamma)*255 + 0.5) }

// LivePacket traduz um quadro para os 382 bytes do Report ID 8. A célula de cada tecla é a da matriz (KEY_MAP): o quadro
// ao vivo não tem o slot ISO da linha 4 que o RGB_COLOR tem. A célula (0,0) nunca é escrita (a tecla que cair nela, o F1 do 70%/100%, fica apagada).
func LivePacket(size string, f LiveFrame) ([]byte, error) {
	p := make([]byte, LivePacketSize)
	p[0] = 8
	for id, c := range f {
		if c == (RGB{}) {
			continue
		}
		cell, ok := keyboard.MatrixCell(size, id)
		if !ok {
			if slices.Contains(keyIDs(size), id) {
				continue // a tecla existe mas não tem célula conhecida (RAlt no 100%): fica apagada
			}
			return nil, fmt.Errorf("tecla %q não existe no layout %s", id, size)
		}
		if cell.Col < 0 || cell.Col > 20 || cell.Row < 0 || cell.Row > 5 {
			return nil, fmt.Errorf("tecla %q na célula (%d,%d), fora do quadro ao vivo", id, cell.Col, cell.Row)
		}
		if cell.Col == 0 && cell.Row == 0 {
			continue // limite do hardware: escrever a célula (0,0) estraga o quadro. É o F1 do 70% e do 100%: fica apagado.
		}
		o := 4 + 3*(6*cell.Col+cell.Row)
		p[o], p[o+1], p[o+2] = linear(c.R), linear(c.G), linear(c.B)
	}
	return p, nil
}

// EncodeLiveFrames gera o conteúdo do .k5frames: cabeçalho de 12 bytes + um pacote de 382 bytes por quadro.
func EncodeLiveFrames(size string, fps int, frames []LiveFrame) ([]byte, error) {
	if fps < 1 || fps > MaxLiveFPS {
		return nil, fmt.Errorf("fps %d fora de 1..%d", fps, MaxLiveFPS)
	}
	if len(frames) == 0 || len(frames) > MaxLiveFrames {
		return nil, fmt.Errorf("%d quadros fora de 1..%d", len(frames), MaxLiveFrames)
	}
	out := make([]byte, framesHeader, framesHeader+len(frames)*LivePacketSize)
	copy(out, framesMagic)
	out[4] = framesVersion
	binary.LittleEndian.PutUint16(out[6:], uint16(fps))
	binary.LittleEndian.PutUint32(out[8:], uint32(len(frames)))
	for i, f := range frames {
		p, err := LivePacket(size, f)
		if err != nil {
			return nil, fmt.Errorf("quadro %d: %w", i, err)
		}
		out = append(out, p...)
	}
	return out, nil
}

// DecodeLiveFrames lê o .k5frames e devolve a taxa e os pacotes. Recusa qualquer arquivo que não seja exatamente o formato.
func DecodeLiveFrames(data []byte) (fps int, packets [][]byte, err error) {
	if len(data) < framesHeader || string(data[:4]) != framesMagic {
		return 0, nil, errors.New("não é um .k5frames")
	}
	if data[4] != framesVersion {
		return 0, nil, fmt.Errorf("versão %d do .k5frames não suportada", data[4])
	}
	fps = int(binary.LittleEndian.Uint16(data[6:]))
	n := int(binary.LittleEndian.Uint32(data[8:]))
	if fps < 1 || fps > MaxLiveFPS || n < 1 || n > MaxLiveFrames {
		return 0, nil, fmt.Errorf("cabeçalho inválido: fps=%d quadros=%d", fps, n)
	}
	if len(data) != framesHeader+n*LivePacketSize {
		return 0, nil, fmt.Errorf("tamanho %d não bate com %d quadros", len(data), n)
	}
	for i := 0; i < n; i++ {
		p := data[framesHeader+i*LivePacketSize : framesHeader+(i+1)*LivePacketSize]
		if err := flashmap.ValidateLiveFrame(p); err != nil {
			return 0, nil, fmt.Errorf("quadro %d: %w", i, err)
		}
		packets = append(packets, p)
	}
	return fps, packets, nil
}
