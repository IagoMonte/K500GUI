package flashmap

import "fmt"

// Transfer é um control transfer que o app pretende enviar ao teclado.
type Transfer struct {
	BmRequestType, BRequest byte
	WValue, WIndex          uint16
	Data                    []byte
}

// Valores medidos no hardware (firmware/FORMATO.md): SET_REPORT feature na interface 1.
const (
	setReportType = 0x21
	setReportReq  = 0x09
	profileWValue = 0x0305 // canal dos perfis (o ID do pacote é o byte 0 = 06)
	liveWValue    = 0x0308 // Report ID 8: quadro ao vivo, só RAM
)

// CheckTransfer é a única porta de saída para o teclado: só passam (1) um pacote de perfil
// válido de 1032 bytes por 0305 e (2) um quadro ao vivo válido de 382 bytes por 0308.
// Qualquer outra coisa (outros IDs, comandos curtos do ID 5, leituras, firmware) é recusada.
func CheckTransfer(t Transfer) error {
	if t.BmRequestType != setReportType || t.BRequest != setReportReq {
		return fmt.Errorf("só SET_REPORT (21/09) é permitido, recebi %02x/%02x", t.BmRequestType, t.BRequest)
	}
	if t.WIndex != 1 {
		return fmt.Errorf("só a interface 1 é permitida, recebi wIndex %d", t.WIndex)
	}
	switch t.WValue {
	case profileWValue:
		if _, err := ValidateProfilePacket(t.Data); err != nil {
			return fmt.Errorf("perfil recusado: %w", err)
		}
	case liveWValue:
		if err := ValidateLiveFrame(t.Data); err != nil {
			return fmt.Errorf("quadro ao vivo recusado: %w", err)
		}
	default:
		return fmt.Errorf("wValue %#04x não permitido (só %#04x perfil e %#04x ao vivo)", t.WValue, profileWValue, liveWValue)
	}
	return nil
}
