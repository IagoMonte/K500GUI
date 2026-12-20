#!/usr/bin/env bash
# E2E da persistência na UI: rascunho, Salvar/Aplicar, pergunta ao sair do perfil, galeria. O disco é simulado
# (o Go é testado em persist_test.go); o falso guarda no localStorage para sobreviver ao recarregar a página.
set -euo pipefail
cd "$(dirname "$0")/.."
PORT=${PORT:-4179}
TMP=$HOME/.dev-browser/tmp
mkdir -p "$TMP"
go run ./cmd/dumpbindings > "$TMP/fixtures-real.json"
(cd frontend && npm run build >/dev/null)
SERVE=$(mktemp -d)
cp -r frontend/dist/. "$SERVE"/
{
  printf 'window.__f=';  cat "$TMP/fixtures-real.json"
  printf ';window.__examples={'
  for f in examples/*.k5live; do printf '%s:%s,' "\"$(basename "$f" .k5live)\"" "$(python3 -c 'import json,sys;print(json.dumps(open(sys.argv[1]).read()))' "$f")"; done
  printf '};'
  cat <<'STUB'
(function(f){
const get=()=>JSON.parse(localStorage.disk||'null')||{profiles:f.initial.profiles,session:null,gallery:window.__examples,applied:[]};
const put=(fn)=>{const d=get();const r=fn(d);localStorage.disk=JSON.stringify(d);return r};
window.__disk=get;
window.go={main:{App:{Layouts:async()=>f.layouts,Sizes:async()=>f.sizes,Modes:async()=>f.modes,Actions:async()=>f.actions,BrowserCodes:async()=>f.codes,MacroKeys:async()=>f.macroKeys,CheckMacro:async(m)=>({bytes:0,max:124,error:""}),KeyData:async()=>f.keyData,InitialState:async()=>f.initial,
UdevRuleInstalled:async()=>false,LiveStatus:async()=>({running:false,state:''}),
Apply:async(s,i)=>put(d=>{d.applied.push(s.profiles[i]);return '/tmp/export'}),
LoadSession:async()=>{const d=get(),s=d.session||{};return{size:s.size||'60%',tab:s.tab||'',profiles:d.profiles,macros:s.macros||f.initial.macros,draft:s.draft||null,liveText:s.liveText||'',warning:''}},
SaveSession:async(q,s)=>put(d=>{d.session=s}),
SaveProfile:async(size,p,m,isNew)=>put(d=>{const i=d.profiles.findIndex(x=>x.name===p.name);if(isNew&&i>=0)throw 'já existe';if(i<0)d.profiles.push(p);else d.profiles[i]=p;return ''}),
RenameProfile:async(a,b)=>put(d=>{d.profiles.find(x=>x.name===a).name=b}),
DeleteProfile:async(n)=>put(d=>{d.profiles=d.profiles.filter(x=>x.name!==n)}),
Gallery:async()=>Object.entries(get().gallery).sort().map(([file,text])=>({file,text})),
LiveSave:async(t,f,o)=>put(d=>{const n=f||JSON.parse(t).name;if(n in d.gallery&&!o)throw 'já existe uma animação salva como "'+n+'"';d.gallery[n]=t;return n})
}}};
})(window.__f);
STUB
} > "$SERVE/stub.js"
sed -i 's#<script#<script src="./stub.js"></script><script#' "$SERVE/index.html"
python3 -m http.server "$PORT" --directory "$SERVE" >/dev/null 2>&1 &
SERVER=$!
trap 'kill $SERVER 2>/dev/null || true; rm -rf "$SERVE"' EXIT
sleep 1
sed "s#__URL__#http://localhost:$PORT/#" scripts/e2e/persist.js | dev-browser --headless --timeout 90
