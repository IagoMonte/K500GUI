# Serviço de live (k500live). Uso: make [OUT=caminho]   (precisa de build/libusb: scripts/build-libusb.sh)
ROOT := $(abspath $(dir $(lastword $(MAKEFILE_LIST)))/../..)
OUT ?= $(ROOT)/build/bin/k500live
CFLAGS ?= -O2 -Wall -Wextra -Werror
SRC := $(wildcard $(dir $(lastword $(MAKEFILE_LIST)))*.c)
$(OUT): $(SRC) $(wildcard $(dir $(lastword $(MAKEFILE_LIST)))*.h)
	@mkdir -p $(dir $@)
	$(CC) $(CFLAGS) -I$(ROOT)/build/libusb/include/libusb-1.0 -o $@ $(SRC) $(ROOT)/build/libusb/lib/libusb-1.0.a -lpthread $(shell pkg-config --libs libsystemd 2>/dev/null || echo -lsystemd) -lm
