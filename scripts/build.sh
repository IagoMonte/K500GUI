#!/usr/bin/env bash
# Build de release (Linux): libusb estática + serviço de live (C) + app Wails. Saída: build/bin/K500GUI e build/bin/k500live
set -euo pipefail
cd "$(dirname "$0")/.."
scripts/build-libusb.sh
make -s -C native/k500live   # serviço de live (build/bin/k500live), ao lado do app
~/go/bin/wails build -tags webkit2_41 "$@"
