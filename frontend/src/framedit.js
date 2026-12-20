// Lógica pura do editor de quadros (sem DOM): cada operação recebe um modo (a forma canônica do livemode.js) e devolve um
// modo NOVO e válido; o original nunca é alterado. A tela só chama estas funções e regrava o texto do .k5live.
import {toColor, validateLiveMode, compileLiveMode, renderLiveMode} from './livemode.js';

const clone = (m) => JSON.parse(JSON.stringify(m));
const STEP = 0.25;        // distância padrão entre quadros novos (s)
const hex2 = (v) => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, '0');

// ---- cores ----
export const rgbToHex = (r, g, b) => '#' + hex2(r) + hex2(g) + hex2(b);
export function scaleHex(hex, f) { const c = toColor(hex); return rgbToHex(c.r * f, c.g * f, c.b * f); }
export function hexToHsv(hex) {
    const c = toColor(hex), r = c.r / 255, g = c.g / 255, b = c.b / 255, mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
    let h = 0;
    if (d) h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
    return {h: ((h * 60) + 360) % 360, s: mx ? d / mx : 0, v: mx};
}
export function hsvToHex(h, s, v) {
    const f = (n) => { const k = (n + (((h % 360) + 360) % 360) / 60) % 6; return v * (1 - s * Math.max(0, Math.min(k, 4 - k, 1))); };
    return rgbToHex(f(5) * 255, f(3) * 255, f(1) * 255);
}
const mixHex = (a, b, t) => { const x = toColor(a), y = toColor(b); return rgbToHex(x.r + (y.r - x.r) * t, x.g + (y.g - x.g) * t, x.b + (y.b - x.b) * t); };
export function fillColor(ids, hex) { const c = toColor(hex), h = rgbToHex(c.r, c.g, c.b); return Object.fromEntries(ids.map((id) => [id, h])); }
// Gradiente entre as teclas escolhidas: 'h' pela posição x (esquerda -> direita), 'v' pela y (cima -> baixo).
// Gradiente com paradas de cor e ângulo. Paradas: [{pos 0..1, color}], pelo menos duas. Ângulo em graus no espaço FÍSICO do
// teclado (largura da tecla em u, linha = 1u; y cresce para baixo): 0° = esquerda→direita, 90° = cima→baixo. O início e o fim da
// barra ficam nas teclas mais distantes ao longo da direção, entre as teclas pedidas.
export const defaultStops = () => [{pos: 0, color: '#ff3b30'}, {pos: 1, color: '#0a84ff'}];
const byPos = (a, b) => a.pos - b.pos;
export function sampleStops(stops, t) {
    const s = [...stops].sort(byPos);
    if (t <= s[0].pos) return s[0].color;
    for (let i = 1; i < s.length; i++) if (t <= s[i].pos) return mixHex(s[i - 1].color, s[i].color, s[i].pos === s[i - 1].pos ? 1 : (t - s[i - 1].pos) / (s[i].pos - s[i - 1].pos));
    return s[s.length - 1].color;
}
// Parada nova com a cor que a barra já tem ali (adicionar não muda o resultado). Devolve a lista ordenada e o índice da nova.
export function addStopAt(stops, pos) {
    const novo = {pos, color: sampleStops(stops, pos)};
    const out = [...stops.map((s) => ({...s})), novo].sort(byPos);
    return {stops: out, index: out.indexOf(out.find((s) => s.pos === pos && s.color === novo.color))};
}
function checkGradient(stops, angle, bri = 100) {
    if (!Array.isArray(stops) || stops.length < 2) throw new Error('o gradiente precisa de pelo menos duas paradas');
    for (const s of stops) {
        if (!/^#[0-9a-fA-F]{6}$/.test(s.color)) throw new Error(`cor inválida na parada: ${s.color}`);
        if (!(s.pos >= 0 && s.pos <= 1)) throw new Error(`posição da parada fora de 0 a 1: ${s.pos}`);
    }
    if (!Number.isFinite(angle)) throw new Error('ângulo inválido');
    if (!(bri >= 0 && bri <= 100)) throw new Error(`brilho do gradiente fora de 0 a 100: ${bri}`);
}
const dim = (hex, bri) => (bri === 100 ? hex : scaleHex(hex, bri / 100));
// Posição normalizada (0..1) de cada tecla pedida ao longo da direção do ângulo.
function along(keys, ids, angle) {
    const rad = (angle * Math.PI) / 180, dx = Math.cos(rad), dy = Math.sin(rad);
    const sel = keys.filter((k) => ids.includes(k.id));
    const proj = (k) => (k.u0 + k.w / 2) * dx + k.row * dy;
    const lo = Math.min(...sel.map(proj)), hi = Math.max(...sel.map(proj));
    return sel.map((k) => [k.id, hi - lo < 1e-9 ? 0 : (proj(k) - lo) / (hi - lo)]);
}
export function gradientColors(keys, ids, stops, angle, bri = 100) {
    checkGradient(stops, angle, bri);
    return Object.fromEntries(along(keys, ids, angle).map(([id, p]) => [id, dim(sampleStops(stops, p), bri)]));
}

// Gradiente em movimento. phase = ciclos já andados (1 = uma volta, o loop emenda); fase positiva anda NO SENTIDO do ângulo (a seta). 'slide': a faixa corre pelo teclado e vai e volta
// (ida e volta é o que deixa a emenda sem salto: as paradas não precisam fechar o ciclo); 'rotate': o ângulo dá a volta.
// Na fase 0 é igual ao gradiente parado.
const fract = (x) => x - Math.floor(x);
const tri = (x) => 1 - Math.abs(2 * fract(x) - 1);
export function gradientAt(keys, ids, stops, angle, motion, phase, bri = 100) {
    if (motion !== 'slide' && motion !== 'rotate') throw new Error(`movimento desconhecido: ${motion}`);
    checkGradient(stops, angle, bri);
    if (motion === 'rotate') return gradientColors(keys, ids, stops, angle + 360 * phase, bri);
    return Object.fromEntries(along(keys, ids, angle).map(([id, p]) => [id, dim(sampleStops(stops, tri(p / 2 - phase)), bri)]));
}
// Quadros de uma volta do loop, igualmente espaçados. `fixed` = cores das teclas fora do alvo, iguais em todos os quadros.
export function gradientFrames({keys, ids, stops, angle, motion, cycles, reverse, count, duration, fixed, brightness = 100}) {
    if (!Number.isInteger(cycles) || cycles < 1 || cycles > 4) throw new Error('ciclos fora de 1 a 4');
    if (!Number.isInteger(count) || count < 2) throw new Error('são precisos pelo menos 2 quadros');
    return Array.from({length: count}, (_, i) => ({
        t: Number((duration * i / count).toFixed(4)),
        keys: {...fixed, ...gradientAt(keys, ids, stops, angle, motion, (reverse ? -1 : 1) * cycles * i / count, brightness)},
    }));
}
// Troca os quadros da camada (gradiente gerado). Nunca deixa a camada sem quadro.
export function setFrames(mode, l, frames) {
    const m = clone(mode), L = layerOf(m, l);
    if (!frames.length) throw new Error('a camada precisa de pelo menos um quadro');
    L.frames = clone(frames);
    return done(m);
}

// ---- animação nova ----
// Arquivo em branco para começar a pintar: uma camada de quadros com um quadro vazio (o editor já a reconhece).
export const blankAnimation = (name) => JSON.stringify({
    format: 'k500gui-livemode', version: 1, name, fps: 30, duration: 2,
    layers: [{type: 'frames', name: 'quadros', blend: 'over', opacity: 1, interp: 'linear', frames: [{t: 0, keys: {}}]}],
}, null, 2);
export function nextAnimationName(names) {
    let n = 1;
    while (names.includes('Nova animação ' + n)) n++;
    return 'Nova animação ' + n;
}

// ---- camadas e quadros ----
export const framesLayerIndex = (m) => m.layers.findIndex((l) => l.type === 'frames');
export function ensureFramesLayer(mode) {
    const m = clone(mode), i = framesLayerIndex(m);
    if (i >= 0) {
        if (!m.layers[i].frames.length) m.layers[i].frames.push({t: 0, keys: {}});
        return {mode: m, index: i};
    }
    m.layers.push({type: 'frames', name: 'quadros', blend: 'over', opacity: 1, interp: 'linear', frames: [{t: 0, keys: {}}]});
    return {mode: m, index: m.layers.length - 1};
}
// ---- layers (a pilha inteira: o painel de layers do editor) ----
const LAYER_PROPS = ['blend', 'opacity', 'hidden'];
export function uniqueLayerName(names, base) {
    let name = base, n = 1;
    while (names.includes(name)) name = `${base} ${++n}`;
    return name;
}
const layerAt = (m, i) => { if (!m.layers[i]) throw new Error(`camada ${i} inexistente`); return m.layers[i]; };
// Layer nova de quadros, vazia, no topo da pilha (a última da lista é a de cima).
export function addLayer(mode) {
    const m = clone(mode), name = uniqueLayerName(m.layers.map((l) => l.name), `Layer ${m.layers.length + 1}`);
    m.layers.push({type: 'frames', name, blend: 'over', opacity: 1, interp: 'linear', frames: [{t: 0, keys: {}}]});
    return {mode: done(m), index: m.layers.length - 1};
}
export function duplicateLayer(mode, i) {
    const m = clone(mode), copy = clone(layerAt(m, i));
    copy.name = uniqueLayerName(m.layers.map((l) => l.name), copy.name);
    m.layers.splice(i + 1, 0, copy);
    return {mode: done(m), index: i + 1};
}
export function deleteLayer(mode, i) {
    const m = clone(mode);
    layerAt(m, i);
    if (m.layers.length <= 1) throw new Error('não dá para excluir a última layer');
    m.layers.splice(i, 1);
    return done(m);
}
export function moveLayer(mode, from, to) {
    const m = clone(mode);
    layerAt(m, from); layerAt(m, to);
    m.layers.splice(to, 0, ...m.layers.splice(from, 1));
    return {mode: done(m), index: to};
}
export function renameLayer(mode, i, name) {
    const m = clone(mode), n = String(name).trim();
    layerAt(m, i);
    if (!n) throw new Error('o nome da layer não pode ficar vazio');
    if (n.length > 40) throw new Error('o nome da layer tem no máximo 40 caracteres');
    if (m.layers.some((l, j) => j !== i && l.name === n)) throw new Error(`já existe uma layer chamada "${n}"`);
    m.layers[i].name = n;
    return done(m);
}
// Só o que o painel muda. Oculta de novo = tira o campo do arquivo.
export function setLayerProp(mode, i, key, value) {
    if (!LAYER_PROPS.includes(key)) throw new Error(`propriedade ${key} desconhecida`);
    const m = clone(mode), L = layerAt(m, i);
    if (key === 'hidden' && !value) delete L.hidden; else L[key] = value;
    return done(m);
}

// Modo do PREVIEW com uma layer em solo: as outras ficam ocultas e a escolhida aparece (mesmo oculta no arquivo). Não altera o original.
export function soloMode(mode, name) {
    if (!name || !mode.layers.some((l) => l.name === name)) return mode;
    return {...mode, layers: mode.layers.map((l) => ({...l, hidden: l.name !== name}))};
}

function layerOf(m, l) {
    const L = m.layers[l];
    if (!L || L.type !== 'frames') throw new Error(`camada ${l} não é uma camada de quadros`);
    return L;
}
function frameOf(m, l, f) {
    const fr = layerOf(m, l).frames[f];
    if (!fr) throw new Error(`quadro ${f} inexistente`);
    return fr;
}
const done = (m) => { const e = validateLiveMode(m); if (e.length) throw new Error('edição inválida:\n' + e.join('\n')); return m; };

// Cor efetiva (hex) de cada tecla que ESTA camada pinta num instante (só a camada, sem as outras).
// layerSampler compila uma vez para quem precisa de muitos instantes (as miniaturas).
export function layerSampler(mode, layerIdx, keys) {
    const {mask, ...layer} = layerOf(mode, layerIdx);
    const compiled = compileLiveMode({duration: mode.duration, fps: mode.fps, layers: [{...layer, blend: 'over', opacity: 1, hidden: false}]});
    return (t) => {
        const r = renderLiveMode(compiled, keys, t), out = {};
        keys.forEach((k, i) => { const c = r.colors[i]; if (c.a >= 0.5) out[k.id] = rgbToHex(c.r, c.g, c.b); });
        return out;
    };
}
export const frameColors = (mode, layerIdx, t, keys) => layerSampler(mode, layerIdx, keys)(t);

export function setKeyColors(mode, l, f, ids, hex) {
    const m = clone(mode), fr = frameOf(m, l, f), c = toColor(hex), h = rgbToHex(c.r, c.g, c.b);
    for (const id of ids) fr.keys[id] = h;
    return done(m);
}
// Aplica várias cores diferentes de uma vez (gradiente, colar): {id: hex}.
export function setKeyMap(mode, l, f, map) {
    const m = clone(mode), fr = frameOf(m, l, f);
    for (const [id, hex] of Object.entries(map)) { const c = toColor(hex); fr.keys[id] = rgbToHex(c.r, c.g, c.b); }
    return done(m);
}
export function clearKeys(mode, l, f, ids) {
    const m = clone(mode), fr = frameOf(m, l, f);
    for (const id of ids) delete fr.keys[id];
    return done(m);
}

// Onde cai um quadro novo depois do quadro idx: no meio até o próximo, ou um passo à frente (estendendo o loop se precisar).
function nextTime(m, l, idx) {
    const L = layerOf(m, l), cur = L.frames[idx], nxt = L.frames[idx + 1];
    if (nxt) return (cur.t + nxt.t) / 2;
    return Math.round((cur.t + STEP) * 1000) / 1000;
}
function insertAfter(mode, l, idx, keysMap, t) {
    const m = clone(mode);
    if (t >= m.duration) m.duration = Math.round((t + STEP) * 1000) / 1000;
    layerOf(m, l).frames.splice(idx + 1, 0, {t, keys: keysMap});
    return m;
}
export function addFrame(mode, l, idx, keys) {
    frameOf(mode, l, idx);
    const t = nextTime(mode, l, idx), ext = clone(mode);
    if (t >= ext.duration) ext.duration = Math.round((t + STEP) * 1000) / 1000;
    const colors = frameColors(ext, l, t, keys);   // o que a camada mostra no instante do quadro novo
    return {mode: done(insertAfter(mode, l, idx, colors, t)), index: idx + 1};
}
export function duplicateFrame(mode, l, idx) {
    const fr = frameOf(mode, l, idx);
    return {mode: done(insertAfter(mode, l, idx, {...fr.keys}, nextTime(mode, l, idx))), index: idx + 1};
}
// Reordena: o conteúdo (as cores) do quadro `from` vai para a posição `to`; os tempos ficam nos mesmos lugares da linha do tempo.
export function moveFrame(mode, l, from, to) {
    const m = clone(mode), L = layerOf(m, l);
    frameOf(m, l, from); frameOf(m, l, to);
    const times = L.frames.map((f) => f.t), [moved] = L.frames.splice(from, 1);
    L.frames.splice(to, 0, moved);
    L.frames.forEach((f, i) => { f.t = times[i]; });
    return {mode: done(m), index: to};
}
// ---- preencher, repetir e extrapolar vários quadros ----
const r4 = (v) => Math.round(v * 10000) / 10000;
const range4 = (from, n) => Array.from({length: n}, (_, k) => from + k);
const picked = (m, l, idxs) => {
    const sel = [...new Set(idxs)].sort((a, b) => a - b);
    sel.forEach((i) => frameOf(m, l, i));
    return sel;
};
const checkCount = (n) => { if (!Number.isInteger(n) || n < 1 || n > 60) throw new Error(`quantidade de quadros fora de 1 a 60: ${n}`); };
// Os quadros depois de `after` andam `by` segundos (abre espaço sem encavalar) e o loop cresce se o último passar dele.
function pushBack(L, m, after, by, room) {
    L.frames.forEach((f, i) => { if (i > after) f.t = r4(f.t + by); });
    const last = Math.max(...L.frames.map((f) => f.t));
    if (last >= m.duration) m.duration = r4(last + room);
}
// Repetir o padrão: copia o BLOCO dos quadros selecionados logo depois do último selecionado, no mesmo ritmo (o passo médio do
// bloco separa a cópia do original). Os quadros que vinham depois andam para frente.
export function duplicateFrames(mode, l, idxs) {
    const m = clone(mode), L = layerOf(m, l), sel = picked(m, l, idxs);
    if (sel.length < 2) throw new Error('para repetir um padrão selecione pelo menos dois quadros');
    const block = sel.map((i) => L.frames[i]), first = block[0].t, last = block[block.length - 1].t;
    const gap = last - first > 0 ? (last - first) / (block.length - 1) : STEP, span = last - first + gap, at = sel[sel.length - 1];
    pushBack(L, m, at, span, 0);   // abre o espaço da cópia; a duração é acertada abaixo, com a cópia já dentro
    const copies = block.map((f) => ({t: r4(last + gap + (f.t - first)), keys: {...f.keys}}));
    L.frames.splice(at + 1, 0, ...copies);
    const end = Math.max(...L.frames.map((f) => f.t));
    if (end >= m.duration) m.duration = r4(end + gap);
    return {mode: done(m), index: at + 1, count: copies.length, selected: range4(at + 1, copies.length)};
}
// Preencher: N quadros novos igualmente espaçados em cada intervalo, com a cor que a interpolação linear já dava ali (transforma a
// interpolação em quadros editáveis; o desenho da animação não muda). Selecionados 2 ou mais: o intervalo entre cada par. Um só:
// entre ele e o próximo; o último interpola de volta até o primeiro, no fim do loop (fecha a emenda).
export function fillFrames(mode, l, idxs, n, keys) {
    checkCount(n);
    return fillGaps(mode, l, idxs, (pairs) => pairs.map(() => n), keys);
}
// Preencher até um total: `total` quadros novos no todo, repartidos entre os intervalos (os primeiros levam o resto da divisão).
export function fillFramesTo(mode, l, idxs, total, keys) {
    if (!Number.isInteger(total) || total < 1 || total > 500) throw new Error(`quantidade de quadros fora de 1 a 500: ${total}`);
    return fillGaps(mode, l, idxs, (pairs) => pairs.map((_, k) => Math.floor(total / pairs.length) + (k < total % pairs.length ? 1 : 0)), keys);
}
// Maior número de quadros entre as layers de quadros, e quanto falta para a layer escolhida chegar lá.
export const maxFrameCount = (mode) => Math.max(0, ...mode.layers.filter((l) => l.type === 'frames').map((l) => l.frames.length));
export const fillDeficit = (mode, l) => Math.max(0, maxFrameCount(mode) - layerOf(mode, l).frames.length);

// Igualar à maior layer: os MESMOS quadros nos mesmos instantes (a mesma duração). A animação desta layer é reamostrada na grade de
// tempo da maior (esticada ou comprimida para caber), então o que ela desenha não muda, só passa a ter o mesmo ritmo e o mesmo tamanho.
// Quadro único não tem o que esticar: a cor se repete na grade.
export function matchLayer(mode, l, keys) {
    const m = clone(mode), L = layerOf(m, l);
    if (fillDeficit(m, l) <= 0) throw new Error('esta layer já tem tantos quadros quanto a maior');
    const big = m.layers.filter((x, i) => i !== l && x.type === 'frames').reduce((a, b) => (b.frames.length > a.frames.length ? b : a));
    const grid = big.frames.map((f) => f.t), gridEnd = grid[grid.length - 1], span = L.frames[L.frames.length - 1].t;
    const lin = clone(m);
    lin.layers[l].interp = 'linear';
    const sample = layerSampler(lin, l, keys);
    L.frames = grid.map((t) => ({t, keys: sample(gridEnd > 0 ? (t / gridEnd) * span : 0)}));
    return {mode: done(m), index: 0, count: grid.length, selected: grid.map((_, i) => i)};
}

// Contexto comum de Preencher e Transição: os pares (intervalos) a trabalhar e um amostrador linear do que a layer MOSTRA em cada instante
// (o mesmo do preview). Selecionados 2 ou mais: o intervalo entre cada par; um só: entre ele e o próximo; o último interpola de volta até
// o primeiro, no fim do loop (fecha a emenda).
function gapContext(m, l, idxs, what) {
    const L = layerOf(m, l), sel = picked(m, l, idxs);
    if (L.frames.length < 2) throw new Error(`${what} precisa de pelo menos dois quadros`);
    const pairs = sel.length === 1 ? [[sel[0], sel[0] + 1 < L.frames.length ? sel[0] + 1 : -1]] : sel.slice(1).map((b, k) => [sel[k], b]);
    return {L, pairs, lin: (keys) => {
        const lin = clone(m);
        lin.layers[l].interp = 'linear';
        if (pairs.some(([, b]) => b < 0)) lin.layers[l].frames.push({t: m.duration, keys: {...L.frames[0].keys}});
        return layerSampler(lin, l, keys);
    }};
}
// Põe os quadros novos na camada (ordenados por tempo) e devolve onde ficaram.
function insertSorted(m, L, added) {
    L.frames = [...L.frames, ...added].sort((a, b) => a.t - b.t);
    const selected = added.map((f) => L.frames.indexOf(f));   // os novos não são contíguos quando há mais de um intervalo
    return {mode: done(m), index: selected[0], count: added.length, selected};
}
function fillGaps(mode, l, idxs, countsOf, keys) {
    const m = clone(mode), {L, pairs, lin} = gapContext(m, l, idxs, 'preencher'), counts = countsOf(pairs), sample = lin(keys), added = [];
    pairs.forEach(([a, b], g) => {
        const t0 = L.frames[a].t, t1 = b < 0 ? m.duration : L.frames[b].t, n = counts[g];
        for (let k = 1; k <= n; k++) { const t = r4(t0 + (t1 - t0) * k / (n + 1)); added.push({t, keys: sample(t)}); }
    });
    return insertSorted(m, L, added);
}

// ---- transição entre dois quadros ----
export const TRANSITIONS = [
    {id: 'linear', label: 'Linear'}, {id: 'smooth', label: 'Suave'}, {id: 'fast', label: 'Rápida'}, {id: 'slow', label: 'Lenta'},
    {id: 'cut', label: 'Corte'}, {id: 'wipe', label: 'Gradiente'}, {id: 'fade', label: 'Brilho'},
];
const CURVES = {linear: (u) => u, smooth: (u) => u * u * (3 - 2 * u), fast: (u) => 1 - (1 - u) * (1 - u), slow: (u) => u * u};
const WIPE_EDGE = 0.35;   // largura da borda da varredura (fração do teclado)
const clamp01 = (v) => Math.max(0, Math.min(1, v));
// Cor de uma tecla no progresso u (0..1) da transição de `a` para `b`; p = posição da tecla ao longo da direção da varredura (0..1).
function transColor(type, a, b, u, p) {
    if (CURVES[type]) return mixHex(a, b, CURVES[type](u));
    if (type === 'cut') return u < 0.5 ? a : b;
    if (type === 'fade') return u < 0.5 ? scaleHex(a, 1 - 2 * u) : scaleHex(b, 2 * u - 1);   // apaga o inicial até o preto e sobe o final
    return mixHex(a, b, clamp01((u * (1 + WIPE_EDGE) - p) / WIPE_EDGE));                       // wipe: a borda anda de p=0 até passar de p=1
}
// Preenche o intervalo entre quadros com N quadros de transição (N por intervalo). type: um de TRANSITIONS; angle: direção da varredura
// (só o 'wipe' usa; 0° = esquerda→direita, 90° = cima→baixo). O "desenho" de cada ponta é o que a layer mostra naquele quadro.
export function transitionFrames(mode, l, idxs, n, type, angle, keys) {
    if (!TRANSITIONS.some((t) => t.id === type)) throw new Error(`transição desconhecida: ${type}`);
    checkCount(n);
    if (!Number.isFinite(angle)) throw new Error('ângulo inválido');
    const m = clone(mode), {L, pairs, lin} = gapContext(m, l, idxs, 'a transição'), sample = lin(keys), added = [];
    for (const [a, b] of pairs) {
        const t0 = L.frames[a].t, t1 = b < 0 ? m.duration : L.frames[b].t, A = sample(t0), B = sample(t1);
        const ids = [...new Set([...Object.keys(A), ...Object.keys(B)])];
        const pos = new Map(type === 'wipe' ? along(keys, ids, angle) : []);
        for (let k = 1; k <= n; k++) {
            const u = k / (n + 1), out = {};
            for (const id of ids) out[id] = transColor(type, A[id] ?? B[id], B[id] ?? A[id], u, pos.get(id) ?? 0);
            added.push({t: r4(t0 + (t1 - t0) * u), keys: out});
        }
    }
    return insertSorted(m, L, added);
}

// FORA DA UI (a pedido do usuário, 2026-12-19: "extrapolar pode tirar"): mantida só com os testes dela, que o projeto não apaga.
// Extrapolar (a série do Excel): a mudança entre os dois últimos selecionados continua nos próximos N quadros, por tecla e por
// canal, no mesmo passo de tempo e limitada a 0..255. Tecla que só aparece no último não tem tendência: fica constante. Empurra o resto.
export function extrapolateFrames(mode, l, idxs, n) {
    checkCount(n);
    const m = clone(mode), L = layerOf(m, l), sel = picked(m, l, idxs);
    if (sel.length < 2) throw new Error('extrapolar precisa de pelo menos dois quadros selecionados');
    const at = sel[sel.length - 1], a = L.frames[sel[sel.length - 2]], b = L.frames[at];
    const step = b.t - a.t > 0 ? b.t - a.t : STEP;
    const frames = [];
    for (let j = 1; j <= n; j++) {
        const keysOut = {};
        for (const [id, c] of Object.entries(b.keys)) {
            if (!(id in a.keys)) { keysOut[id] = c; continue; }
            const x = toColor(a.keys[id]), y = toColor(c);
            keysOut[id] = rgbToHex(y.r + (y.r - x.r) * j, y.g + (y.g - x.g) * j, y.b + (y.b - x.b) * j);   // rgbToHex limita a 0..255
        }
        frames.push({t: r4(b.t + step * j), keys: keysOut});
    }
    pushBack(L, m, at, step * n, 0);
    L.frames.splice(at + 1, 0, ...frames);
    const end = Math.max(...L.frames.map((f) => f.t));
    if (end >= m.duration) m.duration = r4(end + step);
    return {mode: done(m), index: at + 1, count: n, selected: range4(at + 1, n)};
}
// Apaga todos os quadros selecionados (os outros não mudam de tempo). Nunca deixa a camada sem quadro.
export function deleteFrames(mode, l, idxs) {
    const m = clone(mode), L = layerOf(m, l), sel = picked(m, l, idxs);
    if (sel.length >= L.frames.length) throw new Error('não dá para excluir todos os quadros da camada: fica ao menos o último');
    L.frames = L.frames.filter((_, i) => !sel.includes(i));
    return {mode: done(m), index: Math.min(sel[0], L.frames.length - 1)};
}
export function deleteFrame(mode, l, idx) {
    const m = clone(mode), L = layerOf(m, l);
    frameOf(m, l, idx);
    if (L.frames.length <= 1) throw new Error('não dá para excluir o último quadro da camada');
    L.frames.splice(idx, 1);
    return done(m);
}
export function setFrameTime(mode, l, idx, t) {
    if (!Number.isFinite(t)) throw new Error('tempo inválido');
    const m = clone(mode), L = layerOf(m, l), fr = frameOf(m, l, idx);
    const tt = Math.round(Math.min(Math.max(0, t), m.duration - 0.01) * 1000) / 1000;
    L.frames.splice(idx, 1);
    let at = L.frames.findIndex((x) => x.t > tt); if (at < 0) at = L.frames.length;
    fr.t = tt; L.frames.splice(at, 0, fr);
    return {mode: done(m), index: at};
}

// target: índice de camada ou 'modo' (campos do arquivo: name, fps, duration).
export function setLayerOption(mode, target, key, value) {
    const m = clone(mode);
    if (target === 'modo') {
        if (key === 'duration') {
            const last = Math.max(0, ...m.layers.filter((l) => l.type === 'frames').flatMap((l) => l.frames.map((f) => f.t)));
            if (!(value > last)) throw new Error(`duration deve cobrir o último quadro (${last} s)`);
        }
        if (!['name', 'fps', 'duration'].includes(key)) throw new Error(`campo ${key} desconhecido`);
        m[key] = value;
    } else {
        if (!m.layers[target]) throw new Error(`camada ${target} inexistente`);
        m.layers[target][key] = value;
    }
    return done(m);
}

// Desfazer/refazer por instantâneos de texto. push() antes de cada edição; uma edição nova descarta o "refazer".
export class History {
    constructor(limit = 100) { this.limit = limit; this.u = []; this.r = []; }
    push(s) { this.u.push(s); if (this.u.length > this.limit) this.u.shift(); this.r = []; }
    undo(current) { if (!this.u.length) return null; this.r.push(current); return this.u.pop(); }
    redo(current) { if (!this.r.length) return null; this.u.push(current); return this.r.pop(); }
    get canUndo() { return this.u.length > 0; }
    get canRedo() { return this.r.length > 0; }
}
