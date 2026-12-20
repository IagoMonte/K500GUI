#!/usr/bin/env bash
# E2E de ponta a ponta: UI real + Go real, teclado e live falsos, dados numa pasta temporária.
#   scripts/e2e.sh                 todos os cenários de scripts/e2e/real/
#   scripts/e2e.sh perfis          só os que têm "perfis" no nome
# PORT muda a porta (para rodar em paralelo); SKIP_BUILD=1 usa o frontend/dist já compilado.
set -euo pipefail
cd "$(dirname "$0")/.."
PORT=${PORT:-4200}
FILTER=${1:-}
WORK=$(mktemp -d)
[ "${SKIP_BUILD:-}" ] || (cd frontend && npm run build >/dev/null 2>&1)
go test -tags e2e -c -o "$WORK/harness" .
K500_E2E_PORT=$PORT K500_E2E_ROOT="$WORK/data" "$WORK/harness" -test.run '^TestE2EServer$' -test.timeout 0 >"$WORK/server.log" 2>&1 &
SERVER=$!
trap 'kill $SERVER 2>/dev/null || true; rm -rf "$WORK"' EXIT
for _ in $(seq 50); do curl -sf "http://127.0.0.1:$PORT/__world" >/dev/null && break; sleep 0.1; done
kill -0 $SERVER || { cat "$WORK/server.log"; exit 1; }   # porta ocupada: falha alto em vez de testar outro servidor

ran=0 failed=()
for f in scripts/e2e/real/*.js; do
  name=$(basename "$f" .js)
  [[ $name == *"$FILTER"* ]] || continue
  ran=$((ran + 1))
  if cat scripts/e2e/real-lib.js "$f" <(echo; echo 'await finish();') | sed "s#__URL__#http://127.0.0.1:$PORT/#g; s#__PAGE__#e2e-$PORT#g" | dev-browser --headless --timeout 120; then
    echo "ok    $name"
  else
    echo "FALHA $name"; failed+=("$name")
  fi
done
[ $ran -gt 0 ] || { echo "nenhum cenário casa com '$FILTER'"; exit 1; }
echo "$ran cenários, ${#failed[@]} falharam ${failed[*]:-}"
[ ${#failed[@]} -eq 0 ]
