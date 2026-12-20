#!/usr/bin/env bash
# Janela nativa (WebKitGTK) num Xvfb: o que o Chromium dos outros testes não cobre. Renomeia um perfil pelo prompt()
# nativo e confere no disco e depois de reabrir. Configuração, socket e D-Bus vão para uma pasta temporária, e nada
# aqui clica em Aplicar ou Enviar: o teclado real e o ~/.config não são tocados.
# Prints em ~/.dev-browser/tmp/native-*.png. Precisa de xvfb-run, xdotool, ImageMagick e build/libusb.
set -euo pipefail
cd "$(dirname "$0")/.."
TMP=$(mktemp -d)
trap 'rm -rf "$TMP"' EXIT
export SHOTS=$HOME/.dev-browser/tmp TMP
mkdir -p "$SHOTS" "$TMP/config" "$TMP/run" "$TMP/bin"
chmod 700 "$TMP/run"
(cd frontend && npm run build >/dev/null 2>&1)
go build -tags desktop,production,webkit2_41 -o "$TMP/bin/K500GUI" .   # sem k500live ao lado: nenhum serviço sobe

XDG_CONFIG_HOME=$TMP/config XDG_RUNTIME_DIR=$TMP/run PATH=/usr/bin:/bin \
GTK_THEME=Adwaita:dark GDK_BACKEND=x11 LIBGL_ALWAYS_SOFTWARE=1 WEBKIT_DISABLE_DMABUF_RENDERER=1 WEBKIT_DISABLE_COMPOSITING_MODE=1 \
xvfb-run -a -s "-screen 0 1280x800x24" dbus-run-session -- bash -euo pipefail -c '
  STATE=$TMP/config/k500gui/state.json
  open() {
    "$TMP/bin/K500GUI" >"$TMP/app.log" 2>&1 & APP=$!
    for _ in $(seq 100); do [ -s "$STATE" ] && break; sleep 0.2; done
    sleep 2
  }
  close() { kill $APP; wait $APP 2>/dev/null || true; }
  fail() { import -window root "$SHOTS/native-falha.png"; echo "FALHA: $1 (print em $SHOTS/native-falha.png)"; cat "$TMP/app.log"; kill $APP; exit 1; }

  open
  [ -s "$STATE" ] || fail "o app não gravou a sessão ao abrir"
  import -window root "$SHOTS/native-aberto.png"
  # primeira aba: posição relativa à janela (sem gerenciador de janelas ela nasce centralizada)
  eval "$(xdotool search --onlyvisible --name "^K500GUI$" getwindowgeometry --shell | head -5)"
  xdotool mousemove $((X + 52)) $((Y + 28)) click --repeat 2 --delay 80 1
  sleep 1.5
  import -window root "$SHOTS/native-prompt.png"
  xdotool key ctrl+a
  xdotool type --delay 30 "Renomeado"
  xdotool key Return
  sleep 1.5
  import -window root "$SHOTS/native-renomeado.png"
  grep -q "Renomeado" "$STATE" || fail "renomear pelo prompt() nativo não chegou ao disco"
  close

  open
  import -window root "$SHOTS/native-reaberto.png"
  grep -q "Renomeado" "$STATE" || fail "o nome não sobreviveu a reabrir"
  close
  echo "ok    janela nativa: abre, renomeia pelo prompt() e reabre com o nome novo"
'
