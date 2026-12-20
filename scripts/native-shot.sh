#!/usr/bin/env bash
# Abre o binário real do Wails num Xvfb e tira print da janela nativa em ~/.dev-browser/tmp/native.png.
set -euo pipefail
cd "$(dirname "$0")/.."
OUT=$HOME/.dev-browser/tmp/native.png
mkdir -p "$(dirname "$OUT")"
xvfb-run -a -s "-screen 0 1280x800x24" bash -c '
  GTK_THEME=Adwaita:dark GDK_BACKEND=x11 LIBGL_ALWAYS_SOFTWARE=1 WEBKIT_DISABLE_DMABUF_RENDERER=1 WEBKIT_DISABLE_COMPOSITING_MODE=1 ./build/bin/K500GUI >/dev/null 2>&1 &
  APP=$!
  sleep 8
  import -window root "'"$OUT"'"
  kill $APP
'
echo "$OUT"
