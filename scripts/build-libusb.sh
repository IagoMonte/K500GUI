#!/usr/bin/env bash
# Compila a libusb ESTÁTICA em build/libusb (o app a embute: o usuário final não instala libusb).
# Sem libudev (--disable-udev): o binário não ganha dependência de biblioteca nenhuma além da libc.
# Uso: scripts/build-libusb.sh   (idempotente; refaz só se build/libusb/lib/libusb-1.0.a não existir)
set -euo pipefail
cd "$(dirname "$0")/.."
VER=1.0.30
URL=https://github.com/libusb/libusb/releases/download/v$VER/libusb-$VER.tar.bz2
SHA256=fea36f34f9156400209595e300840767ab1a385ede1dc7ee893015aea9c6dbaf  # conferido na 1ª baixada (2026-12-03)
OUT=$PWD/build/libusb
[ -f "$OUT/lib/libusb-1.0.a" ] && { echo "libusb estática já existe em $OUT"; exit 0; }

WORK=$(mktemp -d)   # diretório novo e vazio: o tarball baixado é dado não confiável
trap 'rm -rf "$WORK"' EXIT
curl -fsSL -o "$WORK/libusb.tar.bz2" "$URL"
echo "$SHA256  $WORK/libusb.tar.bz2" | sha256sum -c - >/dev/null || { echo "sha256 da libusb não confere: abortando" >&2; exit 1; }
mkdir "$WORK/src"
tar xjf "$WORK/libusb.tar.bz2" -C "$WORK/src" --strip-components=1
(cd "$WORK/src" && ./configure --prefix="$OUT" --enable-static --disable-shared --disable-udev --with-pic >/dev/null && make -j"$(nproc)" >/dev/null && make install >/dev/null)
echo "libusb $VER estática instalada em $OUT"
