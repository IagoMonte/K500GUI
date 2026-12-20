package hardware

import (
	"errors"
	"testing"

	"github.com/IagoMonte/K500GUI/internal/flashmap"
)

// fakeHandle é um dispositivo USB aberto: grava o que recebeu e devolve quantos bytes "aceitou".
type fakeHandle struct {
	sent   []flashmap.Transfer
	closed bool
	// script de respostas por chamada (0-based); vazio = aceita tudo.
	results []fakeResult
}

type fakeResult struct {
	n   int // 0 = len(data)
	err error
}

func (h *fakeHandle) Control(bm, req byte, wv, wi uint16, data []byte) (int, error) {
	h.sent = append(h.sent, flashmap.Transfer{BmRequestType: bm, BRequest: req, WValue: wv, WIndex: wi, Data: append([]byte(nil), data...)})
	if i := len(h.sent) - 1; i < len(h.results) {
		r := h.results[i]
		if r.err != nil {
			return 0, r.err
		}
		if r.n != 0 {
			return r.n, nil
		}
	}
	return len(data), nil
}

func (h *fakeHandle) Close() error { h.closed = true; return nil }

// opener devolve os handles em sequência e conta quantas aberturas houve.
type opener struct {
	handles []*fakeHandle
	errs    []error // erro da abertura i (0-based); nil = abre
	opens   int
}

func (o *opener) open() (usbHandle, error) {
	i := o.opens
	o.opens++
	if i < len(o.errs) && o.errs[i] != nil {
		return nil, o.errs[i]
	}
	return o.handles[min(i, len(o.handles)-1)], nil
}

// liveTransfer é um quadro ao vivo válido (todo apagado): serve ao guard do helper também.
func liveTransfer() flashmap.Transfer {
	d := make([]byte, 382)
	d[0] = 0x08
	return flashmap.Transfer{BmRequestType: 0x21, BRequest: 0x09, WValue: 0x0308, WIndex: 1, Data: d}
}

// Abrir o USB a cada quadro ao vivo (~30/s) custaria detach+claim toda vez: o handle é reusado.
func TestUSBTransportReusaOHandle(t *testing.T) {
	h := &fakeHandle{}
	o := &opener{handles: []*fakeHandle{h}}
	tr := NewUSBTransport(o.open)
	for i := 0; i < 3; i++ {
		if err := tr.Control(liveTransfer()); err != nil {
			t.Fatal(err)
		}
	}
	if o.opens != 1 || len(h.sent) != 3 {
		t.Fatalf("aberturas=%d envios=%d, queria 1 e 3", o.opens, len(h.sent))
	}
}

// O transfer vai exatamente como o Link mandou: nada de mexer em tipo, request ou índice.
func TestUSBTransportRepassaOTransferSemAlterar(t *testing.T) {
	h := &fakeHandle{}
	tr := NewUSBTransport((&opener{handles: []*fakeHandle{h}}).open)
	in := liveTransfer()
	if err := tr.Control(in); err != nil {
		t.Fatal(err)
	}
	g := h.sent[0]
	if g.BmRequestType != in.BmRequestType || g.BRequest != in.BRequest || g.WValue != in.WValue || g.WIndex != in.WIndex || len(g.Data) != len(in.Data) {
		t.Fatalf("transfer alterado: %+v", g)
	}
}

// Um pacote de perfil entregue pela metade corromperia a flash sem avisar: tem que virar erro.
func TestUSBTransportTransferParcialEhErro(t *testing.T) {
	h := &fakeHandle{results: []fakeResult{{n: 100}}}
	tr := NewUSBTransport((&opener{handles: []*fakeHandle{h}}).open)
	if err := tr.Control(liveTransfer()); err == nil {
		t.Fatal("transfer parcial passou como sucesso")
	}
}

// A UI só consegue oferecer "elevar / instalar regra" se distinguir falta de permissão de qualquer outro erro.
func TestUSBTransportPermissaoNegadaEhErrPermission(t *testing.T) {
	o := &opener{handles: []*fakeHandle{{}}, errs: []error{ErrPermission}}
	err := NewUSBTransport(o.open).Control(liveTransfer())
	if !errors.Is(err, ErrPermission) {
		t.Fatalf("queria ErrPermission, veio %v", err)
	}
}

func TestUSBTransportSemTecladoEhErrNoDevice(t *testing.T) {
	o := &opener{handles: []*fakeHandle{{}}, errs: []error{ErrNoDevice}}
	err := NewUSBTransport(o.open).Control(liveTransfer())
	if !errors.Is(err, ErrNoDevice) {
		t.Fatalf("queria ErrNoDevice, veio %v", err)
	}
}

// Gravar perfil reenumera o USB: o handle antigo morre. Reabrir e reenviar uma vez é seguro
// porque a transferência falhou com NO_DEVICE (nada foi entregue) e o pacote é idempotente.
func TestUSBTransportReabreQuandoODispositivoReenumerou(t *testing.T) {
	velho := &fakeHandle{results: []fakeResult{{}, {err: ErrNoDevice}}}
	novo := &fakeHandle{}
	o := &opener{handles: []*fakeHandle{velho, novo}}
	tr := NewUSBTransport(o.open)
	if err := tr.Control(liveTransfer()); err != nil {
		t.Fatal(err)
	}
	if err := tr.Control(liveTransfer()); err != nil {
		t.Fatalf("não reabriu: %v", err)
	}
	if o.opens != 2 || !velho.closed || len(novo.sent) != 1 {
		t.Fatalf("aberturas=%d velhoFechado=%v enviosNovo=%d", o.opens, velho.closed, len(novo.sent))
	}
}

// Só uma retentativa: se o teclado sumiu de verdade, o erro sobe em vez de girar em loop.
func TestUSBTransportNaoRetentaEmLoop(t *testing.T) {
	h := &fakeHandle{results: []fakeResult{{err: ErrNoDevice}, {err: ErrNoDevice}, {err: ErrNoDevice}}}
	o := &opener{handles: []*fakeHandle{h}}
	err := NewUSBTransport(o.open).Control(liveTransfer())
	if !errors.Is(err, ErrNoDevice) || o.opens > 2 {
		t.Fatalf("err=%v aberturas=%d", err, o.opens)
	}
}

// Outros erros de transferência (timeout, pipe) não derrubam o handle nem são retentados:
// retentar uma gravação de flash às cegas não é decisão do transporte.
func TestUSBTransportOutroErroNaoReenvia(t *testing.T) {
	h := &fakeHandle{results: []fakeResult{{err: errors.New("usb: timeout")}}}
	o := &opener{handles: []*fakeHandle{h}}
	tr := NewUSBTransport(o.open)
	if err := tr.Control(liveTransfer()); err == nil {
		t.Fatal("erro engolido")
	}
	if len(h.sent) != 1 || o.opens != 1 || h.closed {
		t.Fatalf("envios=%d aberturas=%d fechado=%v", len(h.sent), o.opens, h.closed)
	}
}

func TestUSBTransportCloseLiberaOHandle(t *testing.T) {
	h := &fakeHandle{}
	tr := NewUSBTransport((&opener{handles: []*fakeHandle{h}}).open)
	_ = tr.Control(liveTransfer())
	if err := tr.Close(); err != nil || !h.closed {
		t.Fatalf("err=%v fechado=%v", err, h.closed)
	}
}

// Tradução dos códigos da libusb: é ela que decide se a UI mostra o fluxo de permissão.
func TestMapLibusbError(t *testing.T) {
	cases := []struct {
		code int
		want error
	}{{-3, ErrPermission}, {-4, ErrNoDevice}, {-5, ErrNoDevice}}
	for _, c := range cases {
		if err := mapLibusbError(c.code, "x"); !errors.Is(err, c.want) {
			t.Errorf("código %d: %v, queria %v", c.code, err, c.want)
		}
	}
	if err := mapLibusbError(-7, "x"); err == nil || errors.Is(err, ErrPermission) || errors.Is(err, ErrNoDevice) {
		t.Errorf("timeout não pode virar permissão/ausente: %v", err)
	}
	if err := mapLibusbError(0, "x"); err != nil {
		t.Errorf("0 é sucesso: %v", err)
	}
}

// Intenção: Release devolve o teclado a quem precisar (o serviço de live); o envio seguinte reabre sozinho.
func TestUSBTransportReleaseFechaEReabreNoProximoEnvio(t *testing.T) {
	h1, h2 := &fakeHandle{}, &fakeHandle{}
	o := &opener{handles: []*fakeHandle{h1, h2}}
	u := NewUSBTransport(o.open)
	if err := u.Control(liveTransfer()); err != nil {
		t.Fatal(err)
	}
	u.Release()
	if !h1.closed {
		t.Fatal("Release devia fechar o handle (e soltar a interface 1)")
	}
	if err := u.Control(liveTransfer()); err != nil {
		t.Fatal(err)
	}
	if o.opens != 2 || len(h2.sent) != 1 {
		t.Errorf("o envio depois do Release devia reabrir: aberturas=%d enviados=%d", o.opens, len(h2.sent))
	}
	u.Release()
	u.Release() // sem handle aberto: não faz nada
}
