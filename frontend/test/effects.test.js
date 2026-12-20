import test from 'node:test';
import assert from 'node:assert/strict';
import {EFFECT_KEYS, SPEED_FACTORS, MEASURED_PERIODS, buildKeys, effectFrame, makePress, toCss} from '../src/effects.js';

// Grade sintética 14x5 parecida com o 60%: x e y normalizados, seq em serpentina por linha.
function grid(cols = 14, rows = 5) {
    const keys = [];
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
        keys.push({id: `k${r}_${c}`, x: (c + 0.5) / cols, y: r / (rows - 1), row: r, col: c});
    }
    keys.forEach((k, i) => { k.seq = i; k.n = keys.length; });
    return keys;
}
const K = grid();
const at = (mode, t, opts = {}) => effectFrame(mode, K, t, {spd: 4, presses: [], ...opts});
const lit = (frame) => frame.map((f, i) => (f.v > 0.05 ? i : -1)).filter((i) => i >= 0);
const idx = (r, c) => r * 14 + c;

const NATIVE = ['breath', 'wave', 'rainbow', 'reactive', 'rainbow-still', 'color-shift', 'reactive-row', 'rain',
    'reactive-wave', 'fade-cycle', 'reactive-inverse', 'snake', 'zigzag', 'pingpong', 'rainbow-spin', 'rainbow-down',
    'pulse-out', 'bomb', 'pingpong-two', 'reactive-cross'];

// Intenção: todo efeito nativo da UI (menos "off") tem simulação; modo sem simulação cairia no preview errado.
test('todos os efeitos nativos têm simulação', () => {
    assert.deepEqual([...EFFECT_KEYS].sort(), [...NATIVE].sort());
});

test('cada efeito devolve um quadro válido e determinístico', () => {
    for (const m of NATIVE) {
        const a = at(m, 1.7, {presses: [makePress(K[idx(2, 5)], 1.2)]});
        const b = at(m, 1.7, {presses: [makePress(K[idx(2, 5)], 1.2)]});
        assert.equal(a.length, K.length, m);
        assert.deepEqual(a, b, `${m} não é determinístico`);
        for (const f of a) {
            assert.ok(f.v >= 0 && f.v <= 1 && f.h >= 0 && f.h < 360 && f.s >= 0 && f.s <= 1, `${m}: ${JSON.stringify(f)}`);
        }
    }
});

test('velocidade 0 anima mais devagar que a 4', () => {
    for (const m of ['wave', 'rainbow', 'rainbow-down', 'pulse-out', 'color-shift']) {
        const circ = (a, b) => { const d = Math.abs(a - b) % 360; return Math.min(d, 360 - d); };
        // janela curta: com os períodos medidos (1,2 a 11 s) 1 s no nível 4 já dá a volta no círculo do matiz
        const d = (spd) => circ(effectFrame(m, K, 0.2, {spd, presses: []})[idx(2, 7)].h, effectFrame(m, K, 0, {spd, presses: []})[idx(2, 7)].h);
        assert.ok(d(0) < d(4), m);
    }
    assert.ok(SPEED_FACTORS[0] < SPEED_FACTORS[4] && SPEED_FACTORS.every((v, i, a) => !i || v > a[i - 1]));
});

test('arco-íris parado não muda com o tempo e varia com a posição', () => {
    assert.deepEqual(at('rainbow-still', 0), at('rainbow-still', 9));
    assert.notEqual(at('rainbow-still', 0)[idx(2, 0)].h, at('rainbow-still', 0)[idx(2, 13)].h);
});

// Onda (0b): o padrão anda da esquerda para a direita.
test('onda de arco-íris desloca o padrão para a direita', () => {
    const dense = Array.from({length: 100}, (_, i) => ({id: `d${i}`, x: (i + 0.5) / 100, y: 0.5, row: 2, col: i, seq: i, n: 100}));
    const redX = (t) => {
        const f = effectFrame('wave', dense, t, {spd: 4, presses: []});
        let best = 0, bd = 999;
        f.forEach((p, i) => { const d = Math.min(p.h, 360 - p.h); if (d < bd) { bd = d; best = i; } });
        return best;
    };
    const a = redX(0), b = redX(0.4);
    assert.ok(b > a && b - a < 50, `vermelho foi de ${a} para ${b}`);
});

test('arco-íris de cima para baixo depende só da linha', () => {
    const f = at('rainbow-down', 2);
    assert.equal(f[idx(1, 0)].h, f[idx(1, 13)].h);
    assert.notEqual(f[idx(0, 3)].h, f[idx(4, 3)].h);
});

test('pulsante do meio é simétrico em relação ao centro', () => {
    const f = at('pulse-out', 3.1);
    assert.deepEqual(f[idx(2, 2)], f[idx(2, 11)]);
});

// Medido (vídeo, 2026-12-06): o brilho é igual em todas as teclas, mas as cores formam um gradiente fixo
// (azul à esquerda, verde à direita) que não muda de uma respiração para a outra.
test('respiração: brilho uniforme, gradiente de cor fixo, o brilho sobe e desce', () => {
    const f = at('breath', 0.8);
    assert.ok(f.every((p) => p.v === f[0].v));
    assert.notEqual(f[idx(2, 0)].h, f[idx(2, 13)].h, 'gradiente: esquerda e direita com cores diferentes');
    assert.deepEqual(at('breath', 0.8).map((p) => p.h), at('breath', 0.8 + 30).map((p) => p.h), 'a cor não muda com o tempo');
    const vs = Array.from({length: 40}, (_, i) => at('breath', i * 0.1)[0].v);
    assert.ok(Math.max(...vs) - Math.min(...vs) > 0.5);
});

test('troca de cor gradual é uniforme e a cor muda', () => {
    const a = at('color-shift', 0), b = at('color-shift', 6);
    assert.ok(a.every((p) => p.h === a[0].h));
    assert.notEqual(a[0].h, b[0].h);
});

test('ping-pong acende uma coluna que vai e volta', () => {
    const xs = Array.from({length: 120}, (_, i) => {
        const f = at('pingpong', i * 0.05), on = lit(f);
        assert.ok(on.length > 0 && on.length < 14 * 5, 'deve acender só uma faixa');
        return on.reduce((s, j) => s + K[j].x, 0) / on.length;
    });
    assert.ok(Math.min(...xs) < 0.15 && Math.max(...xs) > 0.85, 'deve alcançar as duas bordas');
    const dir = xs.map((x, i) => (i ? Math.sign(x - xs[i - 1]) : 0)).filter(Boolean);
    assert.ok(dir.includes(1) && dir.includes(-1), 'deve inverter o sentido');
});

test('ping-pong de 2 ondas: as faixas são simétricas e se encontram no meio', () => {
    for (let i = 0; i < 60; i++) {
        const on = lit(at('pingpong-two', i * 0.1)).map((j) => K[j].x);
        const mean = on.reduce((s, x) => s + x, 0) / on.length;
        assert.ok(Math.abs(mean - 0.5) < 0.05, `simetria quebrada em ${i}: média ${mean}`);
    }
});

test('cobrinha acende um trecho curto e contíguo que anda', () => {
    // (a passada 0 é a linha 0 da matriz, sem teclas: medir no meio de uma passada visível)
    const a = lit(at('snake', 1.0)), b = lit(at('snake', 1.2));
    assert.ok(a.length >= 3 && a.length <= 12, `${a.length} teclas`);
    assert.notDeepEqual(a, b);
});

test('zigue-zague: linhas vizinhas andam em sentidos opostos', () => {
    const hue = (r, t) => at('zigzag', t)[idx(r, 7)].h;
    // janela curta: com o período medido (0,5 s no nível 4) 0,5 s seria um ciclo inteiro
    const dh0 = ((hue(0, 0.05) - hue(0, 0) + 540) % 360) - 180;
    const dh1 = ((hue(1, 0.05) - hue(1, 0) + 540) % 360) - 180;
    assert.ok(dh0 * dh1 < 0, `linhas 0 e 1: ${dh0} e ${dh1}`);
});

test('bomba: junta no centro e explode para as bordas', () => {
    const center = (f) => f[idx(2, 7)].v + f[idx(2, 6)].v;
    const edge = (f) => f[idx(2, 0)].v + f[idx(2, 13)].v;
    let centerLit = false, edgeLit = false;
    for (let i = 0; i < 200; i++) {
        const f = at('bomb', i * 0.05);
        if (center(f) > 0.3) centerLit = true;
        if (edge(f) > 0.3) edgeLit = true;
    }
    assert.ok(centerLit && edgeLit);
});

// Medido no teclado (vídeo, 2026-12-06, velocidade 2, ciclo de 3,0 s): o bomb nunca apaga tudo. O ciclo é
// ponto no centro -> disco que cresce até cobrir o teclado -> centro apaga e sobra um anel na borda -> o anel
// converge para o centro. Em T (tempo x fator de velocidade) o ciclo dura 2,4.
const BOMB_P = 2.4;
const bombAt = (u, cycle = 0) => at('bomb', (cycle + u) * BOMB_P, {spd: 3});

test('bomba: começa com só o centro aceso, depois o disco cobre o teclado inteiro', () => {
    const start = lit(bombAt(0.05)), full = lit(bombAt(0.33));
    assert.ok(start.length > 0 && start.length <= 12, `ponto inicial com ${start.length} teclas`);
    assert.ok(start.includes(idx(2, 6)) || start.includes(idx(2, 7)), 'o ponto inicial é no centro');
    assert.ok(!start.includes(idx(0, 0)) && !start.includes(idx(4, 13)), 'cantos apagados no início');
    assert.equal(full.length, K.length, 'o disco tem de cobrir todas as teclas');
});

test('bomba: depois de cobrir tudo o centro apaga primeiro e a borda é a última a apagar', () => {
    const f = bombAt(0.5), l = lit(f);
    assert.ok(!l.includes(idx(2, 6)) && !l.includes(idx(2, 7)), 'centro apagado');
    assert.ok(l.includes(idx(2, 0)) && l.includes(idx(2, 13)), 'bordas ainda acesas');
    const ringLater = lit(bombAt(0.7));
    assert.ok(ringLater.length > 0 && ringLater.length < K.length / 2, 'anel que converge, não preenche');
});

test('bomba: a cor por tecla é estável no ciclo e muda a cada ciclo', () => {
    const hue = (f, i) => f[i].h;
    const a = bombAt(0.30), b = bombAt(0.33), c = bombAt(0.33, 1);
    const i = idx(2, 6);
    assert.equal(hue(a, i), hue(b, i), 'a cor não pode mudar dentro do ciclo');
    assert.notEqual(hue(b, i), hue(c, i), 'o ciclo seguinte sorteia outra cor');
    assert.ok(new Set(b.map((x) => Math.round(x.h))).size > 8, 'teclas vizinhas têm cores diferentes');
});

test('chuva: colunas diferentes caem fora de fase e o quadro é estável', () => {
    const f = at('rain', 2.3);
    const col = (c) => [0, 1, 2, 3, 4].map((r) => f[idx(r, c)].v).join();
    assert.ok(new Set([0, 1, 2, 3, 4, 5].map(col)).size > 2);
});

test('cores apagam e acendem: cada tecla varia de 0 a 1 em fases diferentes', () => {
    const vs = Array.from({length: 60}, (_, i) => at('fade-cycle', i * 0.1)[idx(2, 4)].v);
    assert.ok(Math.min(...vs) < 0.1 && Math.max(...vs) > 0.9);
    assert.notEqual(at('fade-cycle', 1)[idx(2, 4)].v, at('fade-cycle', 1)[idx(2, 5)].v);
});

// ---- reativos: dependem das teclas apertadas ----
test('reativos ficam apagados sem tecla apertada', () => {
    for (const m of ['reactive', 'reactive-row', 'reactive-cross', 'reactive-wave']) {
        assert.deepEqual(lit(at(m, 3)), [], m);
    }
});

test('reativo: acende só a tecla e apaga com o tempo', () => {
    const p = makePress(K[idx(2, 5)], 10);
    assert.deepEqual(lit(at('reactive', 10.05, {presses: [p]})), [idx(2, 5)]);
    assert.deepEqual(lit(at('reactive', 14, {presses: [p]})), []);
});

test('reativo na linha: acende a linha da tecla e só ela', () => {
    const p = makePress(K[idx(2, 5)], 10);
    const on = lit(at('reactive-row', 10.05, {presses: [p]}));
    assert.deepEqual(on, Array.from({length: 14}, (_, c) => idx(2, c)));
});

test('reativo em cruz: linha e coluna da tecla', () => {
    const p = makePress(K[idx(2, 5)], 10);
    const on = new Set(lit(at('reactive-cross', 10.05, {presses: [p]})));
    for (let c = 0; c < 14; c++) assert.ok(on.has(idx(2, c)), `linha c${c}`);
    for (let r = 0; r < 5; r++) assert.ok(on.has(idx(r, 5)), `coluna r${r}`);
    assert.ok(!on.has(idx(0, 0)) && !on.has(idx(4, 12)));
});

test('reativo em onda: a frente chega primeiro nas teclas mais perto', () => {
    const p = makePress(K[idx(2, 5)], 10);
    const firstLit = (j) => {
        for (let i = 0; i <= 300; i++) if (at('reactive-wave', 10 + i * 0.01, {presses: [p]})[j].v > 0.3) return i;
        return Infinity;
    };
    assert.ok(firstLit(idx(2, 6)) < firstLit(idx(2, 10)));
    assert.ok(firstLit(idx(2, 10)) < Infinity);
});

test('reativo inverso: tudo aceso, a tecla apertada apaga e volta devagar', () => {
    assert.equal(lit(at('reactive-inverse', 3)).length, K.length);
    const p = makePress(K[idx(2, 5)], 10);
    const v = (t) => at('reactive-inverse', t, {presses: [p]})[idx(2, 5)].v;
    assert.ok(v(10.02) < 0.15 && v(10.7) > v(10.02) && v(13) > 0.95);
});

// ---- layout ----
test('buildKeys normaliza x/y e ignora espaçadores', () => {
    const layout = [[
        {keys: [{id: 'A', w: 1}, {id: 'B', w: 1}]},
        {gap: true},
        {keys: [{id: 'Space', w: 2}, {w: 0.5, blank: true}]},
    ]];
    const ks = buildKeys(layout);
    const byId = Object.fromEntries(ks.map((k) => [k.id, k]));
    assert.deepEqual(ks.map((k) => k.id), ['A', 'B', 'Space']);
    assert.ok(byId.A.x < byId.B.x && byId.Space.x > 0 && byId.Space.x < 1);
    assert.ok(byId.A.y < byId.Space.y && byId.A.row === 0 && byId.Space.row === 2);
    ks.forEach((k) => assert.ok(k.x >= 0 && k.x <= 1 && k.y >= 0 && k.y <= 1 && k.n === 3));
});

test('toCss: tecla apagada vira transparente e o brilho escala o alpha', () => {
    assert.equal(toCss({h: 0, s: 1, v: 0}, 3), 'transparent');
    assert.equal(toCss({h: 0, s: 1, v: 1}, 3), 'rgba(255,0,0,0.75)');
    assert.equal(toCss({h: 120, s: 1, v: 1}, 1), 'rgba(0,255,0,0.35)');
});

// Medido no teclado (vídeo, 2026-12-06, claridade 4): a velocidade NÃO é um fator comum a todos os efeitos. O período
// de cada efeito em cada nível 0..4 é diferente (ex.: onda 3,6 s -> 1,4 s; ping-pong 1,4 s -> 0,6 s). O simulador
// com fator único estava de 1,5x a 8x mais lento. Cada efeito medido tem de repetir o quadro a cada período medido.
test('efeitos medidos repetem o quadro no período medido de cada velocidade', () => {
    const same = (a, b, hue = true) => a.every((c, i) => (!hue || c.v < 0.05 || Math.abs(c.h - b[i].h) < 1) && Math.abs(c.v - b[i].v) < 0.02);
    for (const [mode, periods] of Object.entries(MEASURED_PERIODS)) {
        periods.forEach((P, spd) => {
            const a = at(mode, 0.37, {spd}), b = at(mode, 0.37 + P, {spd}), half = at(mode, 0.37 + P / 2, {spd});
            const hue = mode !== 'bomb'; // bomb sorteia a cor a cada ciclo (medido)
            assert.ok(same(a, b, hue), `${mode} spd ${spd}: não repete em ${P}s`);
            assert.ok(!same(a, half, hue), `${mode} spd ${spd}: igual na metade do período (${P / 2}s), período errado`);
        });
    }
});

test('períodos medidos: mais velocidade nunca deixa o efeito mais lento', () => {
    for (const [mode, periods] of Object.entries(MEASURED_PERIODS)) {
        for (let i = 1; i < 5; i++) assert.ok(periods[i] <= periods[i - 1] + 1e-9, `${mode}: spd ${i} mais lento que ${i - 1}`);
    }
});

// Sentido medido pela fase do matiz (FFT): a onda e o arco-íris andam para um lado, o giratório e a troca de cor
// (color-shift) para o outro. O simulador tinha os dois no sentido contrário ao do teclado.
test('sentido do matiz no tempo bate com o teclado', () => {
    const dh = (mode) => { // variação do matiz (graus, -180..180) da tecla 5,3 entre dois instantes próximos
        const a = at(mode, 1.0, {spd: 3})[idx(2, 5)].h, b = at(mode, 1.05, {spd: 3})[idx(2, 5)].h;
        return ((b - a + 540) % 360) - 180;
    };
    assert.ok(dh('wave') < 0 && dh('rainbow') < 0 && dh('rainbow-down') < 0, 'onda/arco-íris/descendo: matiz diminui');
    assert.ok(dh('rainbow-spin') > 0, 'giratório: matiz aumenta');
    assert.ok(dh('color-shift') < 0, 'troca de cor: matiz diminui');
});

// Medido no teclado (vídeo, 2026-12-06): a cobrinha anda numa matriz de 6 linhas x 21 colunas de LED, mas a linha 0 e
// as colunas 14..20 não têm tecla no 60%: por isso há "vãos" apagados entre as passadas. O ciclo tem 10 passadas
// (linhas 0,1,2,3,4,5,4,3,2,1 da matriz = nenhuma,0,1,2,3,4,3,2,1,0 do teclado) e o sentido alterna a cada passada:
// linhas ímpares da matriz da direita para a esquerda. Ciclo medido: 9,4 / 7,6 / 7,2 / 4,5 / 4,0 s (níveis 0..4).
const SNAKE_ROWS = [-1, 0, 1, 2, 3, 4, 3, 2, 1, 0]; // linha do teclado em cada passada (-1 = linha 0 da matriz, sem teclas)
const snakeAt = (pass, phase) => at('snake', (pass + phase) * MEASURED_PERIODS.snake[3] / 10, {spd: 3});
const litCols = (f) => lit(f).map((i) => i % 14);

test('cobrinha: cada passada percorre uma linha do teclado e a ordem quica entre a linha 0 e a 4', () => {
    SNAKE_ROWS.forEach((row, pass) => {
        const rows = new Set();
        for (let ph = 0; ph < 1; ph += 0.05) lit(snakeAt(pass, ph)).forEach((i) => rows.add(Math.floor(i / 14)));
        assert.deepEqual([...rows], row < 0 ? [] : [row], `passada ${pass}`);
    });
});

test('cobrinha: o sentido alterna a cada passada (linhas ímpares da matriz vão da direita para a esquerda)', () => {
    const head = (pass, ph) => Math.max(...litCols(snakeAt(pass, ph)));
    // passada 1 = linha 0 do teclado = linha 1 da matriz (ímpar): direita -> esquerda
    assert.ok(head(1, 0.9) < head(1, 0.55), 'passada 1 anda para a esquerda');
    // passada 2 = linha 1 do teclado = linha 2 da matriz (par): esquerda -> direita
    assert.ok(head(2, 0.1) < head(2, 0.4), 'passada 2 anda para a direita');
});

test('cobrinha: só um trecho curto aceso por vez e as cores são sorteadas por tecla', () => {
    for (let i = 0; i < 100; i++) assert.ok(lit(at('snake', i * 0.097, {spd: 3})).length <= 6, 'o trecho é curto');
    const f = snakeAt(3, 0.6), cols = lit(f).map((i) => Math.round(f[i].h));
    assert.ok(new Set(cols).size > 1, 'teclas vizinhas com cores diferentes');
});

// ---- reativos: medido no teclado (2026-12-06, toques reais por evdev + vídeo, regressão sobre toques sobrepostos) ----
// Linha, cruz e onda dão um pulso CURTO (~0,25 s) em qualquer velocidade (o simulador usava 1,2 s); o `reactive` simples
// dura 0,9/0,65/0,35 s nas velocidades 0/2/4; a frente da onda anda 19,9/24,8/47,5 teclas/s; na cruz a linha acende
// mais forte que a coluna. As velocidades 1 e 3 são interpoladas (geométrica).
const press = () => makePress(K[idx(2, 5)], 10);
const lastLit = (mode, spd, j) => { // último instante (s depois do toque) em que a tecla j ainda está acesa
    let last = -1;
    for (let i = 0; i <= 400; i++) if (at(mode, 10 + i * 0.01, {spd, presses: [press()]})[j].v > 0.05) last = i * 0.01;
    return last;
};
const firstLitAt = (mode, spd, j) => {
    for (let i = 0; i <= 400; i++) if (at(mode, 10 + i * 0.01, {spd, presses: [press()]})[j].v > 0.3) return i * 0.01;
    return Infinity;
};

test('reativo simples: dura menos quanto maior a velocidade (≈0,9/0,65/0,35 s)', () => {
    const d = [0, 2, 4].map((s) => lastLit('reactive', s, idx(2, 5)));
    assert.ok(d[0] > d[1] && d[1] > d[2], `durações ${d}`);
    [[d[0], 0.9], [d[1], 0.65], [d[2], 0.35]].forEach(([got, want]) => assert.ok(Math.abs(got - want) < 0.25 * want + 0.03, `${got} vs ${want}`));
});

test('linha, cruz e onda: o pulso dura ~0,25 s em qualquer velocidade', () => {
    for (const m of ['reactive-row', 'reactive-cross']) for (const s of [0, 2, 4]) {
        const d = lastLit(m, s, idx(2, 9));
        assert.ok(d > 0.15 && d < 0.4, `${m} spd ${s}: ${d} s`);
    }
});

test('onda: a frente anda 19,9 / 24,8 / 47,5 teclas/s nas velocidades 0 / 2 / 4', () => {
    const near = idx(2, 9), far = idx(2, 13); // 4 teclas de diferença (longe o bastante para o pulso não ficar cortado em t=0)
    for (const [s, v] of [[0, 19.9], [2, 24.8], [4, 47.5]]) {
        const dt = firstLitAt('reactive-wave', s, far) - firstLitAt('reactive-wave', s, near);
        assert.ok(Math.abs(4 / dt - v) < 0.3 * v, `spd ${s}: ${4 / dt} teclas/s, esperado ${v}`);
    }
});

test('cruz: a linha acende mais forte que a coluna e a tecla apertada é a mais forte', () => {
    const f = at('reactive-cross', 10.05, {spd: 2, presses: [press()]});
    assert.ok(f[idx(2, 5)].v > f[idx(2, 9)].v && f[idx(2, 9)].v > f[idx(0, 5)].v, `própria ${f[idx(2, 5)].v} linha ${f[idx(2, 9)].v} coluna ${f[idx(0, 5)].v}`);
});

// ---- rain, fade-cycle, zigzag, pingpong-two: modelados com o que o vídeo mostrou (2026-12-06; sem rodada dedicada) ----
const litFrac = (mode, spd, th = 0.3, T = 20) => { // fração média de teclas acesas ao longo de T s
    let n = 0, on = 0;
    for (let i = 0; i < T * 20; i++) { const f = at(mode, 5 + i * 0.05, {spd}); n += f.length; on += f.filter((p) => p.v > th).length; }
    return on / n;
};

test('rain: gotas descem por coluna (linha de cima antes da de baixo), ~0,2 s por tecla; mais gotas com a velocidade', () => {
    // acha uma gota: instante em que a linha 0 de alguma coluna acende e confere o atraso nas linhas de baixo
    let checked = 0;
    for (let c = 0; c < 14 && checked < 3; c++) for (let i = 0; i < 2000 && checked < 3; i++) {
        const t = 5 + i * 0.01, f = at('rain', t, {spd: 2}), g = at('rain', t - 0.01, {spd: 2});
        if (f[idx(0, c)].v > 0.9 && g[idx(0, c)].v < 0.9) {
            const first = (r) => { for (let k = 0; k < 100; k++) if (at('rain', t + k * 0.01, {spd: 2})[idx(r, c)].v > 0.5) return k * 0.01; return Infinity; };
            assert.ok(first(1) > first(0) && first(2) > first(1) && first(4) > first(2), `coluna ${c} não cai de cima para baixo`);
            assert.ok(first(4) < 0.35, 'a gota cruza o teclado em menos de 0,35 s');
            checked++;
        }
    }
    assert.ok(checked >= 1, 'nenhuma gota encontrada');
    const fr = [0, 2, 4].map((s) => litFrac('rain', s, 0.35));
    assert.ok(fr[0] < fr[1] && fr[1] < fr[2], `fração acesa ${fr}`);
    assert.ok(Math.abs(fr[0] - 0.10) < 0.06 && Math.abs(fr[2] - 0.45) < 0.12, `esperado ~0,10 e ~0,45: ${fr}`);
});

test('fade-cycle: teclas independentes, cada uma acende ~1 s; fração acesa 0,16 (vel. 0) a 0,41 (vel. 4)', () => {
    const f0 = litFrac('fade-cycle', 0), f4 = litFrac('fade-cycle', 4);
    assert.ok(Math.abs(f0 - 0.16) < 0.07 && Math.abs(f4 - 0.41) < 0.1, `fração ${f0} / ${f4}`);
    // independência: duas teclas vizinhas não acendem juntas mais do que o acaso
    const a = [], b = [];
    for (let i = 0; i < 800; i++) { const f = at('fade-cycle', 5 + i * 0.05, {spd: 2}); a.push(f[idx(2, 5)].v); b.push(f[idx(2, 6)].v); }
    const ma = a.reduce((s, v) => s + v) / a.length, mb = b.reduce((s, v) => s + v) / b.length;
    const cov = a.reduce((s, v, i) => s + (v - ma) * (b[i] - mb), 0) / a.length;
    const sd = (arr, m) => Math.sqrt(arr.reduce((s, v) => s + (v - m) ** 2, 0) / arr.length);
    assert.ok(Math.abs(cov / (sd(a, ma) * sd(b, mb))) < 0.25, 'teclas vizinhas correlacionadas');
    // duração de um episódio (>0,3) ~1 s
    const ep = []; let run = 0;
    for (const v of a) { if (v > 0.3) run++; else if (run) { ep.push(run * 0.05); run = 0; } }
    const med = ep.sort((p, q) => p - q)[Math.floor(ep.length / 2)];
    assert.ok(med > 0.8 && med < 1.3, `episódio mediano ${med} s`);
});

test('zigzag: chevron simétrico em torno do centro do teclado, ~19% das teclas acesas', () => {
    const f = at('zigzag', 5.3, {spd: 0});
    for (let r = 0; r < 5; r++) for (let c = 0; c < 7; c++) {
        assert.equal(f[idx(r, c)].v > 0.3, f[idx(r, 13 - c)].v > 0.3, `linha ${r}: coluna ${c} não é simétrica`);
    }
    const fr = litFrac('zigzag', 0);
    assert.ok(fr > 0.1 && fr < 0.35, `fração acesa ${fr}`);
});

test('pingpong-two: duas faixas largas cobrem ~metade do teclado o tempo todo', () => {
    const fr = litFrac('pingpong-two', 2, 0.6);
    assert.ok(fr > 0.3 && fr < 0.6, `fração acesa ${fr}`);
});

// Medido: na fileira de baixo as teclas são largas (Space 6,25u) e várias colunas da matriz de LED pertencem à mesma tecla;
// o simulador usava só o centro `x` e a passada da linha 4 sumia (nenhuma tecla ou uma só acesa por vez).
test('snake: na fileira de baixo cada tecla larga acende quando a cabeça passa por QUALQUER coluna dela', () => {
    const bottom = [['Ctrl', 0, 1.25], ['Win', 1.25, 1.25], ['Alt', 2.5, 1.25], ['Space', 3.75, 6.25], ['Alt2', 10, 1.25], ['Fn', 11.25, 1.25], ['Menu', 12.5, 1.25], ['Ctrl2', 13.75, 1.25]];
    const keys = bottom.map(([id, u0, w], i) => ({id, x: (u0 + w / 2) / 15, y: 1, row: 4, u0, w, seq: i, n: bottom.length}));
    const litIds = new Set(); let maxAtOnce = 0;
    for (let ph = 0; ph < 1; ph += 0.01) {
        const f = effectFrame('snake', keys, (5 + ph) * MEASURED_PERIODS.snake[3] / 10, {spd: 3, presses: []});
        const on = f.map((p, i) => (p.v > 0.05 ? keys[i].id : null)).filter(Boolean);
        on.forEach((i) => litIds.add(i)); maxAtOnce = Math.max(maxAtOnce, on.length);
    }
    assert.deepEqual([...litIds].sort(), keys.map((k) => k.id).sort(), 'todas as teclas da fileira acendem na passada');
    assert.ok(maxAtOnce >= 2, `no máximo ${maxAtOnce} tecla(s) acesa(s) de uma vez: a cauda de 4 colunas cobre mais de uma tecla`);
});

// ---- feedback do usuário no app (2026-12-06) ----
// zigzag: a onda desce e depois SOBE invertendo exatamente o caminho que fez (vai e volta), em vez de repetir só a descida.
test('zigzag: a onda desce e depois sobe invertendo a descida (vai e volta)', () => {
    // T em unidades do ciclo (ida+volta = 2): converte para segundos reais pelo período medido da velocidade 3
    const litSet = (T) => at('zigzag', T * MEASURED_PERIODS.zigzag[3] / 2, {spd: 3}).map((p) => p.v > 0.05).join();
    assert.notEqual(litSet(0.3), litSet(0.6), 'a onda anda');
    for (const T of [0.2, 0.5, 0.9]) assert.equal(litSet(T), litSet(2 - T), `a volta em ${2 - T} tem de repetir a ida em ${T}`);
});

// reativo inverso: a tecla apertada volta com uma cor ALEATÓRIA (a do toque), não com a cor do arco-íris parado.
test('reativo inverso: a tecla apertada volta com a cor sorteada do toque', () => {
    const k = K[idx(2, 5)], p1 = makePress(k, 10), p2 = makePress(k, 17.3);
    const L = 1.4 * 0.25; // no meio da recuperação do nível 4 (qualquer instante com a tecla acesa serve)
    const h1 = at('reactive-inverse', 10.06, {spd: 4, presses: [p1]})[idx(2, 5)], h2 = at('reactive-inverse', 17.36, {spd: 4, presses: [p2]})[idx(2, 5)];
    assert.ok(h1.v > 0 && h2.v > 0, 'a tecla está voltando');
    assert.equal(h1.h, p1.h); assert.equal(h2.h, p2.h);
    assert.notEqual(h1.h, h2.h, 'cada toque sorteia uma cor');
    assert.notEqual(h1.h, at('reactive-inverse', 3)[idx(2, 5)].h, 'não é a cor do arco-íris parado');
});

// arco-íris giratório: o matiz gira em torno do centro do teclado (espiral), não é um gradiente diagonal.
// Teste da intenção: dois pontos opostos em relação ao centro (mesmo raio, ângulos 180 graus de diferença) têm matizes
// quase opostos; um gradiente diagonal não garante isso.
test('rainbow-spin: espiral em torno do centro (pontos opostos ao centro têm matiz ~180 graus de diferença)', () => {
    const f = at('rainbow-spin', 1.3, {spd: 3});
    const circ = (a, b) => { const d = Math.abs(a - b) % 360; return Math.min(d, 360 - d); };
    for (const [r, c] of [[0, 2], [1, 3], [3, 1], [4, 5], [2, 0]]) {
        const a = f[idx(r, c)].h, b = f[idx(4 - r, 13 - c)].h;
        assert.ok(Math.abs(circ(a, b) - 180) < 20, `(${r},${c}) x (${4 - r},${13 - c}): ${circ(a, b)} graus`);
    }
    const g = at('rainbow-spin', 1.3 + 5 / 4, {spd: 3});   // a imagem gira: o padrão de um instante depois é o mesmo girado
    assert.notDeepEqual(f.map((p) => p.h), g.map((p) => p.h));
});

// Feedback do usuário (2026-12-06): o arco-íris ROTATIVO e o GIRATÓRIO são espirais que giram no sentido HORÁRIO (na tela,
// y para baixo: o ângulo atan2(dy, dx) cresce no sentido horário). O padrão tem de ser angular nos dois (matiz ~ ângulo,
// não uma diagonal) e a cor de referência tem de andar para ângulos maiores com o tempo. Em cada tecla fixa o matiz cai no
// rotativo (hue = ângulo) e sobe no giratório (hue = -ângulo): medido pelo sinal da FFT do matiz no vídeo.
const ring = (n = 72, R = 2) => Array.from({length: n}, (_, i) => {
    const th = 2 * Math.PI * i / n;   // y para baixo: th cresce no sentido horário na tela
    return {id: `a${i}`, x: 0.5 + R * Math.cos(th) / 15, y: 0.5 + R * Math.sin(th) / 4, row: 0, seq: i, n};
});
const refAngle = (mode, t, ks) => { // ângulo (rad) da tecla do anel cujo matiz está mais perto de 0 graus
    const f = effectFrame(mode, ks, t, {spd: 3, presses: []});
    let best = 0, bd = 1e9;
    f.forEach((p, i) => { const d = Math.min(p.h % 360, 360 - (p.h % 360)); if (d < bd) { bd = d; best = i; } });
    return 2 * Math.PI * best / ks.length;
};
test('rainbow e rainbow-spin: a espiral gira no sentido horário', () => {
    const ks = ring();
    for (const mode of ['rainbow', 'rainbow-spin']) {
        const dt = MEASURED_PERIODS[mode][3] / 60;                    // 1/60 do período: giro pequeno, sem dar a volta
        const a0 = refAngle(mode, 1.0, ks), a1 = refAngle(mode, 1.0 + dt, ks);
        const d = ((a1 - a0 + 3 * Math.PI) % (2 * Math.PI)) - Math.PI;   // variação do ângulo em (-pi, pi]
        assert.ok(d > 0 && d < Math.PI / 4, `${mode}: a cor de referência andou ${(d * 180 / Math.PI).toFixed(1)} graus (esperado > 0 = horário)`);
    }
});

test('rainbow rotativo: espiral (matiz por ângulo), não diagonal: teclas opostas ao centro ~180 graus', () => {
    const f = at('rainbow', 1.3, {spd: 3});
    const circ = (a, b) => { const d = Math.abs(a - b) % 360; return Math.min(d, 360 - d); };
    for (const [r, c] of [[0, 2], [1, 3], [3, 1], [4, 5], [2, 0]]) {
        const a = f[idx(r, c)].h, b = f[idx(4 - r, 13 - c)].h;
        assert.ok(Math.abs(circ(a, b) - 180) < 20, `(${r},${c}) x (${4 - r},${13 - c}): ${circ(a, b)} graus`);
    }
});

// Esclarecimento do usuário (2026-12-06): rotativo = espiral de hipnose (matiz depende do ângulo E do raio, as faixas se
// enrolam); giratório = moinho de vento (matiz só do ângulo: cunhas/pás retas saindo do centro). Os dois no sentido horário.
test('rotativo é espiral (o matiz muda ao longo de um raio) e giratório é moinho (o matiz não muda ao longo do raio)', () => {
    const along = (mode) => { // mesma direção a partir do centro, a 1 e a 2 teclas de distância na horizontal
        const ks = [{id: 'r1', x: 0.5 + 1 / 15, y: 0.5, row: 0, seq: 0, n: 2}, {id: 'r2', x: 0.5 + 2 / 15, y: 0.5, row: 0, seq: 1, n: 2}];
        const f = effectFrame(mode, ks, 1.3, {spd: 3, presses: []});
        const d = Math.abs(f[0].h - f[1].h) % 360; return Math.min(d, 360 - d);
    };
    assert.ok(along('rainbow') > 20, `rotativo: ${along('rainbow')} graus ao longo do raio, esperado uma espiral`);
    assert.ok(along('rainbow-spin') < 1, `giratório: ${along('rainbow-spin')} graus ao longo do raio, esperado 0 (moinho)`);
});
