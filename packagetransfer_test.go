package main

import (
	"bytes"
	"encoding/hex"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"
)

// libusb falsa para o firmware/packageTransfer.c: nada aqui toca USB. O que iria ao teclado cai em $SENT.
const fakeLibusbH = `
typedef struct libusb_device_handle libusb_device_handle;
int libusb_init(void *);
libusb_device_handle *libusb_open_device_with_vid_pid(void *, int, int);
int libusb_kernel_driver_active(libusb_device_handle *, int);
int libusb_detach_kernel_driver(libusb_device_handle *, int);
int libusb_claim_interface(libusb_device_handle *, int);
int libusb_release_interface(libusb_device_handle *, int);
const char *libusb_error_name(int);
int libusb_control_transfer(libusb_device_handle *, int, int, int, int, unsigned char *, int, int);
void libusb_close(libusb_device_handle *);
void libusb_exit(void *);
`
const fakeLibusbC = `
#include <stdio.h>
#include <stdlib.h>
#include <libusb-1.0/libusb.h>
int libusb_init(void *c) { return 0; }
libusb_device_handle *libusb_open_device_with_vid_pid(void *c, int v, int p) { return (libusb_device_handle *)1; }
int libusb_kernel_driver_active(libusb_device_handle *d, int i) { return 0; }
int libusb_detach_kernel_driver(libusb_device_handle *d, int i) { return 0; }
int libusb_claim_interface(libusb_device_handle *d, int i) { return 0; }
int libusb_release_interface(libusb_device_handle *d, int i) { return 0; }
const char *libusb_error_name(int e) { return "fake"; }
void libusb_close(libusb_device_handle *d) {}
void libusb_exit(void *c) {}
int libusb_control_transfer(libusb_device_handle *d, int bm, int rq, int wv, int wi, unsigned char *data, int n, int t) {
	FILE *f = fopen(getenv("SENT"), "wb");
	fwrite(data, 1, n, f);
	fclose(f);
	return n;
}
`

// O utilitário grava direto na flash: um arquivo truncado, grande demais ou com lixo tem de ser recusado
// ANTES de abrir o USB. Antes da correção ele mandava 2064 bytes de um arquivo malformado.
func TestPackageTransferSoEnviaPacoteInteiroEBemFormado(t *testing.T) {
	dir := t.TempDir()
	write := func(name, content string) string {
		p := filepath.Join(dir, name)
		if err := os.MkdirAll(filepath.Dir(p), 0o700); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(p, []byte(content), 0o600); err != nil {
			t.Fatal(err)
		}
		return p
	}
	write("inc/libusb-1.0/libusb.h", fakeLibusbH)
	bin := filepath.Join(dir, "packageTransfer")
	if out, err := exec.Command("gcc", "-I", filepath.Join(dir, "inc"), "-o", bin, "firmware/packageTransfer.c", write("fake.c", fakeLibusbC)).CombinedOutput(); err != nil {
		t.Fatalf("não compilou: %v\n%s", err, out)
	}

	sent := filepath.Join(dir, "sent")
	run := func(content string) ([]byte, error) {
		os.Remove(sent)
		cmd := exec.Command(bin, "258a", "0049", "21", "09", "0305", "1", write("in.hex", content))
		cmd.Env = append(os.Environ(), "SENT="+sent)
		err := cmd.Run()
		b, _ := os.ReadFile(sent)
		return b, err
	}

	full := strings.Repeat("a5", 1032)
	for name, content := range map[string]string{
		"corrido":              full,
		"com espaços e linhas": strings.ReplaceAll(full, "a5a5", "a5 A5\r\n"),
	} {
		b, err := run(content)
		if err != nil || !bytes.Equal(b, bytes.Repeat([]byte{0xa5}, 1032)) {
			t.Errorf("%s: err=%v, %d bytes enviados (%s)", name, err, len(b), hex.EncodeToString(b[:min(len(b), 8)]))
		}
	}
	for name, content := range map[string]string{
		"vazio":              "",
		"só espaços":         "  \n\t\n",
		"curto":              full[:len(full)-2],
		"longo":              full + "a5",
		"dois pacotes":       full + full,
		"dígito sobrando":    full + "a",
		"dígito faltando":    full[:len(full)-1],
		"caractere inválido": "zz" + full[2:],
		"com prefixo 0x":     "0x" + full[2:],
	} {
		if b, err := run(content); err == nil || len(b) != 0 {
			t.Errorf("%s: err=%v, enviou %d bytes", name, err, len(b))
		}
	}
}
