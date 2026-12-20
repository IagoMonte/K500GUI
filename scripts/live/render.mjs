// uso: node render.mjs ARQUIVO.k5live LAYOUT.json   ->  JSON de quadros {"fps":N,"frames":[{id:[r,g,b]}]} (renderFrames do app)
// LAYOUT.json: saída de `go run ./cmd/fxgen layout`.
import {readFileSync} from 'node:fs';
const src = (f) => new URL(`../../frontend/src/${f}`, import.meta.url).href;
const {parseLiveMode, renderFrames} = await import(src('livemode.js'));
const {buildKeys} = await import(src('effects.js'));
const mode = parseLiveMode(readFileSync(process.argv[2], 'utf8'));
const {frames, errors} = renderFrames(mode, buildKeys(JSON.parse(readFileSync(process.argv[3], 'utf8'))));
if (errors.length) { console.error('erros no modo:', JSON.stringify(errors)); process.exit(1); }
console.log(JSON.stringify({fps: mode.fps, frames}));
