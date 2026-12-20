#!/usr/bin/env bash
# E2E da aba Live mode (UI com bindings simulados pela saída real do Go). Capturas em ~/.dev-browser/tmp/livemode*.png.
set -euo pipefail
cd "$(dirname "$0")/.."
PORT=${PORT:-4177}
TMP=$HOME/.dev-browser/tmp
mkdir -p "$TMP"
go run ./cmd/dumpbindings > "$TMP/fixtures-real.json"
(cd frontend && npm run build >/dev/null)
SERVE=$(mktemp -d)
cp -r frontend/dist/. "$SERVE"/
{
  printf 'window.go={main:{App:(function(f){return{Layouts:async()=>f.layouts,Sizes:async()=>f.sizes,Modes:async()=>f.modes,Actions:async()=>f.actions,BrowserCodes:async()=>f.codes,MacroKeys:async()=>f.macroKeys,CheckMacro:async(m)=>({bytes:0,max:124,error:""}),KeyData:async()=>f.keyData,InitialState:async()=>f.initial,Apply:async()=>"/tmp/k500gui-export",UdevRuleInstalled:async()=>false,'
  # Serviço de live simulado: guarda o que o app mandou em window.__live e o estado em window.__svc; __liveFail faz o envio falhar (como o Wails, com texto).
  cat <<'STUB'
LiveSend:async(s,f2,fr)=>{if(window.__liveFail)return Promise.reject(window.__liveFail);(window.__live=window.__live||[]).push({size:s,fps:f2,n:fr.length,first:fr[0]});window.__svc={running:true,state:'playing',frames:fr.length,fps:f2,sent:1,error:''}},LiveStop:async()=>{window.__stops=(window.__stops||0)+1;const o=window.__svc||{};window.__svc={running:true,state:'stopped',frames:o.frames||0,fps:o.fps||0,sent:0,error:''}},LiveStatus:async()=>window.__svc||{running:false,state:'',frames:0,fps:0,sent:0,error:''}
STUB
  printf '}})('; cat "$TMP/fixtures-real.json"; printf ')}};'
} > "$SERVE/stub.js"
sed -i 's#<script#<script src="./stub.js"></script><script#' "$SERVE/index.html"
python3 -m http.server "$PORT" --directory "$SERVE" >/dev/null 2>&1 &
SERVER=$!
trap 'kill $SERVER 2>/dev/null || true; rm -rf "$SERVE"' EXIT
sleep 1
sed "s#__URL__#http://localhost:$PORT/#" scripts/e2e/livemode.js | dev-browser --headless --timeout 90
