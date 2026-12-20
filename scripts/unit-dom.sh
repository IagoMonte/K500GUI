#!/usr/bin/env bash
# Testes unitários dos módulos da UI (frontend/testkit) num Chromium headless.
#   scripts/unit-dom.sh            todos os arquivos de frontend/testkit/cases/
#   scripts/unit-dom.sh tabs       só os casos cujo nome ("arquivo::caso") contém "tabs"
# PORT muda a porta.
set -euo pipefail
cd "$(dirname "$0")/.."
PORT=${PORT:-4300}
FILTER=${1:-}
OUT=$(mktemp -d)
(cd frontend && node_modules/.bin/vite build --config testkit/vite.config.js --outDir "$OUT" --emptyOutDir --logLevel warn)
go run ./cmd/dumpbindings >"$OUT/testkit/.fixtures.json"   # layouts, ações e estado inicial vêm do Go de verdade
python3 -m http.server "$PORT" --bind 127.0.0.1 --directory "$OUT" >/dev/null 2>&1 &
SERVER=$!
trap 'kill $SERVER 2>/dev/null || true; rm -rf "$OUT"' EXIT
URL="http://127.0.0.1:$PORT/testkit/unit.html"
for _ in $(seq 100); do curl -sf "$URL" >/dev/null && break; sleep 0.1; done
kill -0 $SERVER   # porta ocupada: falha alto em vez de testar outro servidor

run_file() {   # um processo do dev-browser por arquivo, para nenhum passar do tempo limite
  sed "s#__URL__#$URL#; s#__FILE__#$1#; s#__FILTER__#$FILTER#; s#__PAGE__#unit-$PORT#" <<'JS' | dev-browser --headless --timeout 120
const page = await browser.getPage("__PAGE__");
await page.setViewportSize({ width: 1280, height: 800 });
await page.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
await page.goto("__URL__");
await page.waitForFunction(() => window.__cases, null, { timeout: 15000, polling: 50 });
const names = (await page.evaluate(() => window.__cases)).filter((n) => n.startsWith("__FILE__::") && n.includes("__FILTER__"));
let failed = 0;
for (const name of names) {
  await page.goto("__URL__?case=" + encodeURIComponent(name));
  const r = await page.waitForFunction(() => window.__result, null, { timeout: 10000, polling: 50 }).then((h) => h.jsonValue()).catch((e) => ({ ok: false, error: "sem resultado: " + e.message }));
  console.log((r.ok ? "ok    " : "FALHA ") + name);
  if (!r.ok) { console.log(r.error); failed++; }
}
if (names.length) console.log(names.length + " casos de __FILE__, " + failed + " falharam");
if (failed) throw new Error(failed + " casos falharam");
JS
}

bad=0
for f in frontend/testkit/cases/*.js; do run_file "$(basename "$f" .js)" || bad=1; done
exit $bad
