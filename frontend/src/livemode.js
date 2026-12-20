// Formato de arquivo e motor de renderização dos live modes (sem DOM, testável em node). Especificação: livemode.md.
// Um live mode é uma lista de CAMADAS compostas de baixo para cima. Cada camada é uma fórmula (código JS que devolve a cor
// de cada tecla a cada instante) ou quadros-chave (cor por tecla ao longo do tempo). O resultado é uma cor sRGB (0..255) por
// tecla, o que o usuário vê na tela; a tradução para os 382 bytes do quadro ao vivo (gama, mapa de células) vem depois.

export const FORMAT = 'k500gui-livemode';
export const VERSION = 1;
export const EXTENSION = '.k5live';

const BLENDS = ['over', 'add', 'max'], INTERPS = ['linear', 'hold'], TYPES = ['formula', 'frames'];
const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const layerName = (l, i) => (typeof l.name === 'string' && l.name ? l.name : `camada ${i + 1}`);

// ---- cores ----
const fract = (v) => v - Math.floor(v);
const hsvToRgb = (h, s, v) => {
    const f = (n) => { const k = (n + (((h % 360) + 360) % 360) / 60) % 6; return v * (1 - s * Math.max(0, Math.min(k, 4 - k, 1))); };
    return [f(5) * 255, f(3) * 255, f(1) * 255];
};
const chan = (v, what) => {
    if (!isNum(v) || v < -0.5 || v > 255.5) throw new Error(`canal ${what} inválido: ${v}`);
    return Math.min(255, Math.max(0, v));
};
// Aceita: null/undefined/false (transparente), '#rgb', '#rrggbb', [r,g,b(,a)], {r,g,b,a?}, {h,s,v,a?}. Qualquer outra coisa é erro.
export function toColor(c) {
    if (c === null || c === undefined || c === false) return {r: 0, g: 0, b: 0, a: 0};
    if (typeof c === 'string') {
        const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(c);
        if (!m) throw new Error(`cor inválida: ${JSON.stringify(c)}`);
        const h = m[1].length === 3 ? [...m[1]].map((x) => x + x).join('') : m[1];
        return {r: parseInt(h.slice(0, 2), 16), g: parseInt(h.slice(2, 4), 16), b: parseInt(h.slice(4), 16), a: 1};
    }
    if (Array.isArray(c) && (c.length === 3 || c.length === 4)) {
        return {r: chan(c[0], 'r'), g: chan(c[1], 'g'), b: chan(c[2], 'b'), a: c.length === 4 ? alpha(c[3]) : 1};
    }
    if (c && typeof c === 'object' && 'h' in c) {
        if (!isNum(c.h) || !isNum(c.s) || !isNum(c.v) || c.s < -1e-6 || c.s > 1 + 1e-6 || c.v < -1e-6 || c.v > 1 + 1e-6) throw new Error(`cor hsv inválida: ${JSON.stringify(c)}`);
        const [r, g, b] = hsvToRgb(c.h, Math.min(1, Math.max(0, c.s)), Math.min(1, Math.max(0, c.v)));
        return {r, g, b, a: 'a' in c ? alpha(c.a) : 1};
    }
    if (c && typeof c === 'object' && 'r' in c) return {r: chan(c.r, 'r'), g: chan(c.g, 'g'), b: chan(c.b, 'b'), a: 'a' in c ? alpha(c.a) : 1};
    throw new Error(`cor inválida: ${JSON.stringify(c)}`);
}
const alpha = (a) => { if (!isNum(a) || a < -1e-6 || a > 1 + 1e-6) throw new Error(`alfa inválido: ${a}`); return Math.min(1, Math.max(0, a)); };
const validColor = (c) => { try { return toColor(c), true; } catch { return false; } };

// ---- validação e arquivo ----
export function validateLiveMode(m) {
    const e = [];
    if (!m || typeof m !== 'object' || Array.isArray(m)) return ['o arquivo precisa ser um objeto'];
    if (m.format !== FORMAT) e.push(`format deve ser "${FORMAT}" (veio ${JSON.stringify(m.format)})`);
    if (m.version !== VERSION) e.push(`versão ${JSON.stringify(m.version)} não suportada (esperado ${VERSION})`);
    if ('fps' in m && !(isNum(m.fps) && m.fps > 0 && m.fps <= 240)) e.push('fps deve ser um número entre 0 e 240');
    if ('duration' in m && !(isNum(m.duration) && m.duration > 0)) e.push('duration deve ser um número > 0 (segundos)');
    if ('name' in m && typeof m.name !== 'string') e.push('name deve ser texto');
    if (!Array.isArray(m.layers)) { e.push('layers deve ser uma lista'); return e; }
    m.layers.forEach((l, i) => {
        const n = layerName(l || {}, i), at = `camada ${i + 1} (${n})`;
        if (!l || typeof l !== 'object') return e.push(`${at}: precisa ser um objeto`);
        if (!TYPES.includes(l.type)) return e.push(`${at}: type ${JSON.stringify(l.type)} desconhecido (use ${TYPES.join(' ou ')})`);
        if ('blend' in l && !BLENDS.includes(l.blend)) e.push(`${at}: blend deve ser ${BLENDS.join(', ')}`);
        if ('opacity' in l && !(isNum(l.opacity) && l.opacity >= 0 && l.opacity <= 1)) e.push(`${at}: opacity deve estar entre 0 e 1`);
        if ('hidden' in l && typeof l.hidden !== 'boolean') e.push(`${at}: hidden deve ser verdadeiro ou falso`);
        if ('mask' in l && !(Array.isArray(l.mask) && l.mask.every((k) => typeof k === 'string'))) e.push(`${at}: mask deve ser uma lista de ids de tecla`);
        if (l.type === 'formula') {
            if (typeof l.code !== 'string' || !l.code.trim()) e.push(`${at}: code ausente`);
            return;
        }
        if ('interp' in l && !INTERPS.includes(l.interp)) e.push(`${at}: interp deve ser ${INTERPS.join(' ou ')}`);
        if (!Array.isArray(l.frames)) return e.push(`${at}: frames deve ser uma lista`);
        let prev = -Infinity;
        l.frames.forEach((f) => {
            if (!f || !isNum(f.t) || f.t < 0) return e.push(`${at}: quadro sem t válido (segundos >= 0)`);
            if (f.t < prev) e.push(`${at}: quadros fora de ordem (t=${f.t} depois de t=${prev})`);
            prev = Math.max(prev, f.t);
            if (!f.keys || typeof f.keys !== 'object') return e.push(`${at}: quadro t=${f.t} sem keys`);
            for (const [k, c] of Object.entries(f.keys)) if (!validColor(c)) e.push(`${at}: cor ${JSON.stringify(c)} inválida (quadro t=${f.t}, tecla ${k})`);
        });
    });
    return e;
}

// Forma canônica: todos os campos explícitos, na mesma ordem. É o que se grava e o que parseLiveMode devolve.
function canonical(m) {
    return {
        format: FORMAT, version: VERSION, name: m.name ?? '', fps: m.fps ?? 30, duration: m.duration ?? 4,
        layers: m.layers.map((l, i) => {
            const base = {type: l.type, name: layerName(l, i), blend: l.blend ?? 'over', opacity: l.opacity ?? 1};
            if (l.mask) base.mask = [...l.mask];
            if (l.hidden === true) base.hidden = true;
            if (l.type === 'formula') return {...base, code: l.code};
            return {...base, interp: l.interp ?? 'linear', frames: l.frames.map((f) => ({t: f.t, keys: {...f.keys}}))};
        }),
    };
}
export function serializeLiveMode(m) {
    const err = validateLiveMode(m);
    if (err.length) throw new Error('live mode inválido:\n' + err.join('\n'));
    return JSON.stringify(canonical(m), null, 2) + '\n';
}
export function parseLiveMode(text) {
    let raw;
    try { raw = JSON.parse(text); } catch (e) { throw new Error(`JSON inválido: ${e.message}`); }
    const err = validateLiveMode(raw);
    if (err.length) throw new Error('live mode inválido:\n' + err.join('\n'));
    return canonical(raw);
}

// ---- motor ----
const HELPERS = {
    hsv: (h, s = 1, v = 1) => hsvToRgb(h, Math.min(1, Math.max(0, s)), Math.min(1, Math.max(0, v))),
    rgb: (r, g, b) => [r, g, b],
    clamp: (v, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v)),
    fract, tri: (v) => 1 - Math.abs(2 * fract(v) - 1),
    hash: (n) => fract(Math.sin(n * 127.1 + 311.7) * 43758.5453),
    mix: (a, b, k) => (Array.isArray(a) ? a.map((v, i) => v + (b[i] - v) * k) : a + (b - a) * k),
    sin: Math.sin, cos: Math.cos, abs: Math.abs, floor: Math.floor, ceil: Math.ceil, min: Math.min, max: Math.max,
    pow: Math.pow, sqrt: Math.sqrt, atan2: Math.atan2, hypot: Math.hypot, PI: Math.PI,
};
const ARGS = ['t', 'x', 'y', 'row', 'col', 'i', 'n', 'id', 'u', 'w', 'seq'];

// Compila uma vez: fórmulas viram funções, quadros viram a linha do tempo de cada tecla. Erros de sintaxe ficam em .errors.
export function compileLiveMode(mode) {
    const errors = [], layers = mode.layers.map((l, i) => {
        const name = layerName(l, i), out = {name, blend: l.blend ?? 'over', opacity: l.opacity ?? 1, mask: l.mask ? new Set(l.mask) : null, type: l.type, hidden: l.hidden === true};
        if (out.hidden) return out;   // oculta: não compila nem roda (fórmula oculta não pode acusar erro)
        if (l.type === 'formula') {
            try { out.fn = new Function(...ARGS, ...Object.keys(HELPERS), l.code); } catch (e) { errors.push({layer: name, key: null, message: `sintaxe: ${e.message}`}); }
        } else {
            out.interp = l.interp ?? 'linear'; out.tracks = new Map();
            for (const f of l.frames) for (const [id, c] of Object.entries(f.keys)) {
                if (!out.tracks.has(id)) out.tracks.set(id, []);
                out.tracks.get(id).push({t: f.t, c: toColor(c)});
            }
        }
        return out;
    });
    return {layers, errors, duration: mode.duration ?? 4, fps: mode.fps ?? 30};
}

const OFF = () => ({r: 0, g: 0, b: 0, a: 0});
function sampleTrack(track, tl, interp) {
    if (!track || !track.length) return OFF();
    if (tl <= track[0].t) return {...track[0].c};
    let i = 0, hi = track.length - 1;   // último quadro com t <= tl (busca binária: há modos com milhares)
    while (i < hi) { const m = (i + hi + 1) >> 1; if (track[m].t <= tl) i = m; else hi = m - 1; }
    const a = track[i], b = track[i + 1];
    if (!b || interp === 'hold') return {...a.c};
    const k = (tl - a.t) / (b.t - a.t || 1);
    return {r: a.c.r + (b.c.r - a.c.r) * k, g: a.c.g + (b.c.g - a.c.g) * k, b: a.c.b + (b.c.b - a.c.b) * k, a: a.c.a + (b.c.a - a.c.a) * k};
}
function blend(kind, d, s) {   // d = o que já está, s = a camada nova
    if (s.a <= 0) return d;
    if (kind === 'add') return {r: Math.min(255, d.r * d.a + s.r * s.a), g: Math.min(255, d.g * d.a + s.g * s.a), b: Math.min(255, d.b * d.a + s.b * s.a), a: Math.max(d.a, s.a)};
    if (kind === 'max') return {r: Math.max(d.r, s.r), g: Math.max(d.g, s.g), b: Math.max(d.b, s.b), a: Math.max(d.a, s.a)};
    const a = s.a + d.a * (1 - s.a);
    return a <= 0 ? OFF() : {r: (s.r * s.a + d.r * d.a * (1 - s.a)) / a, g: (s.g * s.a + d.g * d.a * (1 - s.a)) / a, b: (s.b * s.a + d.b * d.a * (1 - s.a)) / a, a};
}

// keys: as teclas do buildKeys (id, x, y, row, u0, w, seq). t em segundos. Devolve {colors: [{r,g,b,a}], errors}.
export function renderLiveMode(compiled, keys, t) {
    const errors = [...compiled.errors], n = keys.length, tl = ((t % compiled.duration) + compiled.duration) % compiled.duration;
    let acc = keys.map(OFF);
    for (const L of compiled.layers) {
        if (L.hidden || (L.type === 'formula' && !L.fn)) continue;
        keys.forEach((k, i) => {
            let s;
            if (L.mask && !L.mask.has(k.id)) s = OFF();
            else if (L.type === 'frames') s = sampleTrack(L.tracks.get(k.id), tl, L.interp);
            else {
                try {
                    const col = k.u0 !== undefined ? Math.floor(k.u0 + (k.w ?? 1) / 2) : Math.floor(k.x * 15);
                    s = toColor(L.fn(t, k.x, k.y, k.row, col, i, n, k.id, k.x * 15, k.w ?? 1, k.seq ?? i, ...Object.values(HELPERS)));
                } catch (e) { errors.push({layer: L.name, key: k.id, message: String(e?.message ?? e)}); s = OFF(); }
            }
            acc[i] = blend(L.blend, acc[i], {...s, a: s.a * L.opacity});
        });
    }
    return {colors: acc, errors};
}

// Quadros para o serviço de tray (.k5frames): amostra o modo em instantes i/fps, i = 0..duration*fps-1, de modo que o
// instante `duration` volte ao quadro 0. O LED não tem alfa: a transparência vira brilho (cor * alfa sobre o preto).
// Cada quadro é {idDaTecla: [r,g,b]} sRGB 0..255, só com as teclas acesas. Devolve {frames, errors} (erros sem repetição).
export const MAX_EXPORT_FRAMES = 18000; // o mesmo limite do serviço (pack.MaxLiveFrames)
export function renderFrames(mode, keys, fps = mode.fps) {
    const n = Math.max(1, Math.round(mode.duration * fps));
    if (n > MAX_EXPORT_FRAMES) throw new Error(`${n} quadros (duration x fps) passa do limite de ${MAX_EXPORT_FRAMES}`);
    const compiled = compileLiveMode(mode), frames = [], errors = [];
    for (let i = 0; i < n; i++) {
        const r = renderLiveMode(compiled, keys, i / fps), f = {};
        errors.push(...r.errors);
        r.colors.forEach((c, k) => {
            const rgb = [c.r, c.g, c.b].map((v) => Math.max(0, Math.min(255, Math.round(v * c.a))));
            if (rgb.some((v) => v > 0)) f[keys[k].id] = rgb;
        });
        frames.push(f);
    }
    return {frames, errors: uniqueErrors(errors, Infinity).list.map(({count, ...e}) => e)};
}

// ---- auxiliares da tela ----
// Junta os erros repetidos (uma fórmula quebrada repete o mesmo erro em cada tecla a cada quadro) e corta o excesso.
export function uniqueErrors(errors, max = 6) {
    const seen = new Map();
    for (const e of errors) {
        const k = `${e.layer}\u0000${e.key}\u0000${e.message}`;
        if (seen.has(k)) seen.get(k).count++; else seen.set(k, {layer: e.layer, key: e.key, message: e.message, count: 1});
    }
    const all = [...seen.values()];
    return {list: all.slice(0, max), hidden: Math.max(0, all.length - max)};
}
// Cor do preview (mesma convenção dos efeitos: alfa máximo 0,95; tecla apagada = transparente).
export function cssColor(c) {
    if (c.a < 0.04) return 'transparent';
    return `rgba(${Math.round(c.r)},${Math.round(c.g)},${Math.round(c.b)},${+(c.a * 0.95).toFixed(2)})`;
}
export const loopTime = (t, duration) => ((t % duration) + duration) % duration;
