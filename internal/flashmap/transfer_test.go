package flashmap

import "testing"

func transfer(wValue uint16, data []byte) Transfer {
	return Transfer{BmRequestType: 0x21, BRequest: 0x09, WValue: wValue, WIndex: 1, Data: data}
}

// Intenção: o ÚNICO jeito de gravar a flash é um pacote de perfil válido por 0305/1032 bytes;
// o ÚNICO outro envio permitido é o quadro ao vivo por 0308/382 bytes. O resto é recusado.
func TestTransferenciasPermitidas(t *testing.T) {
	for _, f := range []string{"Full_KEY_MAP.hex", "Full_RGB_COLOR.hex", "Full_RGB_EFFECT.hex", "Setas_KEY_MAP.hex"} {
		if err := CheckTransfer(transfer(0x0305, load(t, f))); err != nil {
			t.Errorf("%s: %v", f, err)
		}
	}
	if err := CheckTransfer(transfer(0x0308, liveFrame())); err != nil {
		t.Fatal(err)
	}
}

func TestTransferenciasRecusadas(t *testing.T) {
	km := load(t, "Full_KEY_MAP.hex")
	live := liveFrame()
	cases := map[string]Transfer{
		"perfil por wValue 0306":            transfer(0x0306, km),
		"perfil por wValue 0308":            transfer(0x0308, km),
		"quadro ao vivo por 0305":           transfer(0x0305, live),
		"quadro ao vivo por 0306":           transfer(0x0306, live),
		"comando curto do ID 5 (5 bytes)":   transfer(0x0305, []byte{0x06, 0x83, 0x00, 0x00, 0x00}),
		"comando de leitura 83 no ID 5":     transfer(0x0305, []byte{0x05, 0x83, 0xd4, 0x00, 0x00}),
		"wValue 0x0105 (input)":             transfer(0x0105, km),
		"wValue 0x0205 (output)":            transfer(0x0205, km),
		"wValue 0x0300":                     transfer(0x0300, km),
		"wValue 0x0307":                     transfer(0x0307, km),
		"wIndex 0":                          {BmRequestType: 0x21, BRequest: 0x09, WValue: 0x0305, WIndex: 0, Data: km},
		"wIndex 2":                          {BmRequestType: 0x21, BRequest: 0x09, WValue: 0x0305, WIndex: 2, Data: km},
		"GET_REPORT (bRequest 01)":          {BmRequestType: 0x21, BRequest: 0x01, WValue: 0x0305, WIndex: 1, Data: km},
		"SET_IDLE (bRequest 0a)":            {BmRequestType: 0x21, BRequest: 0x0a, WValue: 0x0305, WIndex: 1, Data: km},
		"bmRequestType a1 (device-to-host)": {BmRequestType: 0xa1, BRequest: 0x09, WValue: 0x0305, WIndex: 1, Data: km},
		"bmRequestType 40 (vendor)":         {BmRequestType: 0x40, BRequest: 0x09, WValue: 0x0305, WIndex: 1, Data: km},
		"dados vazios":                      transfer(0x0305, nil),
		"firmware (tamanho 61440)":          transfer(0x0305, make([]byte, 61440)),
	}
	for name, tr := range cases {
		if CheckTransfer(tr) == nil {
			t.Errorf("%s: transferência aceita", name)
		}
	}
}

// Intenção: o cabeçalho é validado DENTRO da transferência: um pacote de perfil adulterado
// (endereço de flash trocado) não passa nem pelo caminho 0305.
func TestTransferenciaRecusaPacoteAdulterado(t *testing.T) {
	km := load(t, "Full_KEY_MAP.hex")
	km[2] = 0xe0 // endereço dentro da faixa gravável, mas que não é o do KEY_MAP
	if CheckTransfer(transfer(0x0305, km)) == nil {
		t.Fatal("aceitou KEY_MAP com endereço adulterado")
	}
}
