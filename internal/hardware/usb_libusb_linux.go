//go:build linux

package hardware

/*
// libusb estática embutida (scripts/build-libusb.sh gera build/libusb): sem dependência no sistema do usuário.
#cgo CFLAGS: -I${SRCDIR}/../../build/libusb/include/libusb-1.0
#cgo LDFLAGS: ${SRCDIR}/../../build/libusb/lib/libusb-1.0.a -lpthread
#include <libusb.h>
#include <stdlib.h>

// Abre o dispositivo vid:pid pela lista (libusb_open_device_with_vid_pid esconde o motivo da falha).
// Em erro devolve o código libusb negativo em *err e NULL.
static libusb_device_handle *k500_open(libusb_context *ctx, int vid, int pid, int *err) {
	libusb_device **list;
	ssize_t n = libusb_get_device_list(ctx, &list);
	if (n < 0) { *err = (int)n; return NULL; }
	libusb_device_handle *h = NULL;
	*err = LIBUSB_ERROR_NO_DEVICE;
	for (ssize_t i = 0; i < n; i++) {
		struct libusb_device_descriptor d;
		if (libusb_get_device_descriptor(list[i], &d) != 0) continue;
		if (d.idVendor != vid || d.idProduct != pid) continue;
		int r = libusb_open(list[i], &h);
		if (r != 0) { *err = r; h = NULL; }
		break;
	}
	libusb_free_device_list(list, 1);
	return h;
}
*/
import "C"

import (
	"fmt"
	"unsafe"
)

const (
	keyboardVID = 0x258a
	keyboardPID = 0x0049
	keyboardIf  = 1
	ctrlTimeout = 1000 // ms
)

type libusbHandle struct {
	ctx *C.libusb_context
	h   *C.libusb_device_handle
}

// OpenLibusb devolve o Transport real (libusb), ainda sem abrir o dispositivo: a abertura
// acontece no primeiro envio, e os erros vêm como ErrPermission / ErrNoDevice.
func OpenLibusb() *USBTransport { return NewUSBTransport(openLibusbHandle) }

func openLibusbHandle() (usbHandle, error) {
	var ctx *C.libusb_context
	if r := C.libusb_init(&ctx); r != 0 {
		return nil, mapLibusbError(int(r), "libusb_init")
	}
	var code C.int
	h := C.k500_open(ctx, keyboardVID, keyboardPID, &code)
	if h == nil {
		C.libusb_exit(ctx)
		return nil, mapLibusbError(int(code), "abrir teclado")
	}
	lh := &libusbHandle{ctx: ctx, h: h}
	if C.libusb_kernel_driver_active(h, keyboardIf) == 1 {
		if r := C.libusb_detach_kernel_driver(h, keyboardIf); r != 0 {
			lh.Close()
			return nil, mapLibusbError(int(r), "desvincular driver da interface 1")
		}
	}
	if r := C.libusb_claim_interface(h, keyboardIf); r != 0 {
		lh.Close()
		return nil, mapLibusbError(int(r), "reivindicar interface 1")
	}
	return lh, nil
}

func (l *libusbHandle) Control(bm, req byte, wv, wi uint16, data []byte) (int, error) {
	var p *C.uchar
	if len(data) > 0 {
		p = (*C.uchar)(unsafe.Pointer(&data[0]))
	}
	n := C.libusb_control_transfer(l.h, C.uint8_t(bm), C.uint8_t(req), C.uint16_t(wv), C.uint16_t(wi), p, C.uint16_t(len(data)), ctrlTimeout)
	if n < 0 {
		return 0, mapLibusbError(int(n), fmt.Sprintf("control transfer %02x/%02x wValue %#04x", bm, req, wv))
	}
	return int(n), nil
}

func (l *libusbHandle) Close() error {
	if l.h != nil {
		C.libusb_release_interface(l.h, keyboardIf)
		// Devolve a interface 1 ao kernel: macro, mídia e mouse do teclado saem por ela, e sem driver o SO nunca os
		// recebe. O erro é ignorado de propósito (o teclado pode ter reenumerado ao gravar, e então o kernel já a religou).
		C.libusb_attach_kernel_driver(l.h, keyboardIf)
		C.libusb_close(l.h)
		l.h = nil
	}
	if l.ctx != nil {
		C.libusb_exit(l.ctx)
		l.ctx = nil
	}
	return nil
}
