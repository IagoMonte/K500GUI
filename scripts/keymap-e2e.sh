#!/usr/bin/env bash
# E2E do keyMap (remap, arrastar, marca modificada, macros bloqueadas) contra os dados reais do Go.
set -euo pipefail
cd "$(dirname "$0")/.."
PORT=${PORT:-4175}
TMP=$HOME/.dev-browser/tmp
mkdir -p "$TMP"
go run ./cmd/dumpbindings > "$TMP/fixtures-real.json"
(cd frontend && npm run build >/dev/null)
SERVE=$(mktemp -d)
cp -r frontend/dist/. "$SERVE"/
{ printf 'window.go={main:{App:(function(f){return{Layouts:async()=>f.layouts,Sizes:async()=>f.sizes,Modes:async()=>f.modes,Actions:async()=>f.actions,BrowserCodes:async()=>f.codes,MacroKeys:async()=>f.macroKeys,CheckMacro:async(m)=>({bytes:0,max:124,error:""}),KeyData:async()=>f.keyData,InitialState:async()=>f.initial,Apply:async()=>"/tmp/k500gui-export"}})('; cat "$TMP/fixtures-real.json"; printf ')}};'; } > "$SERVE/stub.js"
sed -i 's#<script#<script src="./stub.js"></script><script#' "$SERVE/index.html"
python3 -m http.server "$PORT" --directory "$SERVE" >/dev/null 2>&1 &
SERVER=$!
trap 'kill $SERVER 2>/dev/null || true; rm -rf "$SERVE"' EXIT
sleep 1
sed "s#__URL__#http://localhost:$PORT/#" scripts/e2e/keymap.js | dev-browser --headless --timeout 90
