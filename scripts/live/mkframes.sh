#!/usr/bin/env bash
# uso: scripts/live/mkframes.sh ARQUIVO.k5live SAIDA.k5frames   (tamanho 60%; passa pelo mesmo caminho do app: renderFrames -> pack)
set -euo pipefail
cd "$(dirname "$0")/../.."
tmp=$(mktemp -d); trap 'rm -rf "$tmp"' EXIT
go run ./cmd/fxgen layout > "$tmp/layout.json"
node scripts/live/render.mjs "$1" "$tmp/layout.json" > "$tmp/frames.json"
fps=$(node -e 'console.log(JSON.parse(require("fs").readFileSync(process.argv[1])).fps)' "$tmp/frames.json")
node -e 'process.stdout.write(JSON.stringify(JSON.parse(require("fs").readFileSync(process.argv[1])).frames))' "$tmp/frames.json" | go run ./cmd/k5frames 60% "$fps" > "$2"
ls -l "$2" | awk '{print $5" bytes"}'
