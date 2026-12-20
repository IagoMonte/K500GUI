// Simulador dos efeitos nativos do teclado (preview da UI). Puro e determinístico: sem DOM, sem relógio.
// Os efeitos reais rodam no firmware (firmware/FORMATO.md); aqui só reproduzimos o que se vê.
// Cada efeito vira, por tecla, uma cor HSV: h 0..360, s 0..1, v 0..1 (v = intensidade).

// Velocidade da UI (0..4) -> fator de tempo. 0 é o mais lento possível e 4 satura (medido no hardware).
export const SPEED_FACTORS = [0.3, 0.55, 0.8, 1, 1.4];

// Medido no teclado (vídeo 30 fps, 2026-12-06, claridade 4; scripts em scratchpad, resumo em firmware/FORMATO.md):
// a velocidade NÃO é um fator comum. Período (s) de cada efeito nos níveis 0..4 e o período da fórmula em T
// (NOMINAL_T). Efeitos fora da tabela (zigzag, pingpong-two, rain, fade-cycle, snake, reativos) ainda usam
// SPEED_FACTORS: faltam medir. Os reativos não dá para medir sem apertar tecla.
export const MEASURED_PERIODS = {
    wave: [3.62, 3.13, 2.53, 1.95, 1.39],
    rainbow: [9.99, 8.03, 5.12, 3.30, 2.53],
    'rainbow-spin': [6.83, 5.94, 5.00, 4.02, 3.10],
    'rainbow-down': [5.77, 4.31, 2.88, 2.03, 1.16],
    'color-shift': [11.38, 10.24, 9.31, 6.21, 3.41],
    breath: [6.1, 5.0, 4.1, 3.2, 2.2],
    'pulse-out': [5.8, 4.3, 2.9, 2.0, 1.2],
    bomb: [3.7, 3.7, 2.9, 2.2, 1.4],        // spd 0 e 1 iguais: confirmar
    pingpong: [1.4, 1.1, 1.0, 0.8, 0.6],    // autocorrelação fraca (r 0,6-0,8): aproximado
    // Ciclo completo (10 passadas). Medido pelos pares de passadas na linha 0 do teclado.
    snake: [9.4, 7.6, 7.2, 4.5, 4.0],
    // Só o período do brilho de UMA tecla foi medido (mediana das autocorrelações, r 0,4-0,8); a forma real é mais
    // complexa que a do simulador (zigzag real acende só 19-49% das teclas; pingpong-two cobre ~75-85%).
    zigzag: [1.3, 1.0, 0.9, 0.7, 0.5],
    'pingpong-two': [1.5, 1.5, 1.2, 0.9, 0.6],
};
const NOMINAL_T = {wave: 1 / 0.3, rainbow: 5, 'rainbow-spin': 5, 'rainbow-down': 4, 'color-shift': 12.5,
    breath: 1 / 0.35, 'pulse-out': 2, bomb: 2.4, pingpong: 2 / 0.35, snake: 10, zigzag: 2, 'pingpong-two': 2 / 0.3};

const fract = (v) => v - Math.floor(v);
const tri = (v) => 1 - Math.abs(2 * fract(v) - 1);                  // 0 -> 1 -> 0 a cada período
const bounce = (v) => { const f = fract(v / 2) * 2; return f < 1 ? f : 2 - f; }; // vai e volta em 0..1
const hue = (v) => 360 * fract(v);
const hash = (n) => fract(Math.sin(n * 127.1 + 311.7) * 43758.5453);
const clamp01 = (v) => Math.min(1, Math.max(0, v));
const px = (h, v, s = 1) => ({h: hue(h / 360), s, v: clamp01(v)});
const DARK = {h: 0, s: 1, v: 0};
// Reativos: medido no teclado (2026-12-06; toques reais por evdev + vídeo, regressão sobre toques sobrepostos). Tempos em
// SEGUNDOS reais (não escalam com SPEED_FACTORS). Velocidades 1 e 3 interpoladas (geométrica) entre as medidas 0, 2 e 4.
const interp5 = (a0, a2, a4) => [a0, Math.sqrt(a0 * a2), a2, Math.sqrt(a2 * a4), a4];
const REACT_LIFE = interp5(0.9, 0.65, 0.35);      // reactive simples: do toque até apagar
const WAVE_SPEED = interp5(19.9, 24.8, 47.5);     // reactive-wave: frente em teclas/s
const INV_LIFE = interp5(1.4, 0.48, 0.17);        // reactive-inverse: tempo para a tecla voltar (pouca confiança: r 0,08-0,25)
const PULSE = 0.25;                               // linha, cruz e onda: o pulso dura ~0,25 s em qualquer velocidade
const ROW_GAIN = 0.6, CROSS_ROW_GAIN = 0.55, CROSS_COL_GAIN = 0.3;  // brilho relativo à tecla apertada (=1)
const KEY_U = 15, ROWS_U = 4;
// rain / fade-cycle: medidos no vídeo (2026-12-06, sem rodada dedicada). Tempos em segundos reais, velocidades 0..4.
const RAIN_RATE = [0.55, 0.85, 1.05, 1.4, 2.1];          // gotas por coluna por segundo
const RAIN_ROW_DELAY = [0.06, 0.05, 0.045, 0.04, 0.03];  // s por linha (a gota desce de cima para baixo)
const FADE_RATE = [0.18, 0.19, 0.24, 0.28, 0.46];        // episódios por tecla por segundo (teclas independentes)
const FADE_LEN = 1.45;                                    // um episódio (triangular) com amplitude sorteada: ~1 s acima de 0,3                     // x normalizado -> teclas; y normalizado -> linhas (60%)

// Posição de cada tecla na grade desenhada: x/y normalizados, linha visual e ordem em serpentina.
export function buildKeys(layout) {
    const rowsMax = Math.max(...layout.map((b) => b.length));
    const blockW = layout.map((b) => Math.max(...b.map((r) => (r.keys || []).reduce((s, k) => s + k.w, 0))));
    const total = blockW.reduce((s, w) => s + w, 0) || 1;
    const keys = [];
    let off = 0;
    layout.forEach((block, bi) => {
        block.forEach((r, ri) => {
            let x = off;
            for (const k of r.keys || []) {
                if (!k.blank) keys.push({id: k.id, x: (x + k.w / 2) / total, y: rowsMax > 1 ? ri / (rowsMax - 1) : 0, row: ri, u0: x, w: k.w});
                x += k.w;
            }
        });
        off += blockW[bi];
    });
    const rows = [...new Set(keys.map((k) => k.row))].sort((a, b) => a - b);
    let seq = 0;
    rows.forEach((r, i) => {
        const inRow = keys.filter((k) => k.row === r).sort((a, b) => a.x - b.x);
        (i % 2 ? inRow.reverse() : inRow).forEach((k) => { k.seq = seq++; });
    });
    keys.forEach((k) => { k.n = keys.length; });
    return keys;
}

// Um toque de tecla (clique ou teclado) que os efeitos reativos usam.
export const makePress = (key, t0) => ({id: key.id, x: key.x, y: key.y, row: key.row, t0, h: (t0 * 83) % 360});

// Cada efeito recebe a tecla k, o tempo escalado T (s) e o contexto {t, sp, spd, presses}.
// react(vida, forma): vida(c) = segundos de duração do toque; forma(k, p, age, c) = brilho 0..1. Idade em segundos reais.
const react = (life, shape) => (k, T, c) => {
    let best = DARK;
    for (const p of c.presses) {
        const age = c.t - p.t0;
        if (age < 0 || age > life(c)) continue;
        const v = shape(k, p, age, c);
        if (v > best.v) best = {h: p.h, s: 1, v};
    }
    return best;
};
const pulse = (age) => (age < 0.12 ? 1 : Math.max(0, 1 - (age - 0.12) / (PULSE - 0.12)));
const spdIdx = (c) => Math.min(4, Math.max(0, c.spd));

const FX = {
    'rainbow-still': (k) => px(360 * k.x, 1),
    // gradiente fixo (azul à esquerda -> verde à direita) que só pulsa; a cor não muda de uma respiração para a outra
    breath: (k, T) => px(230 - 105 * k.x, 0.1 + 0.9 * tri(T * 0.35)),
    'color-shift': (k, T) => px(-360 * T * 0.08, 1),
    // Ambos giram no sentido HORÁRIO (usuário, 2026-12-06). Na tela y cresce para baixo, então atan2(dy, dx) cresce no sentido
    // horário. ROTATIVO = espiral de hipnose (matiz = ângulo + raio; cada tecla vê o matiz CAIR no tempo). GIRATÓRIO = moinho de
    // vento (matiz só do ângulo, cunhas retas saindo do centro; cada tecla vê o matiz SUBIR), como a FFT do vídeo mediu.
    rainbow: (k, T) => {
        const dx = (k.x - 0.5) * KEY_U, dy = (k.y - 0.5) * ROWS_U;
        return px(360 * (Math.atan2(dy, dx) / (2 * Math.PI) + Math.hypot(dx, dy) * 0.12 - T * 0.2), 1);
    },
    'rainbow-spin': (k, T) => {
        const dx = (k.x - 0.5) * KEY_U, dy = (k.y - 0.5) * ROWS_U;
        return px(360 * (-Math.atan2(dy, dx) / (2 * Math.PI) + T * 0.2), 1);   // moinho: só o ângulo, sem termo de raio
    },
    wave: (k, T) => px(360 * (k.x - T * 0.3), 1),
    'rainbow-down': (k, T) => px(360 * (k.y * 0.85 - T * 0.25), 1),
    'pulse-out': (k, T) => { const d = Math.abs(k.x - 0.5) * 2; return px(360 * (d * 0.7 - T * 0.5), 0.35 + 0.65 * tri(d - T * 0.5)); },
    // Medido (vídeo): chevrons em V simétricos em torno do centro (|dx| + linha = const) que se expandem; ~19% das teclas acesas.
    // A fase em Λ do vídeo é a volta da mesma onda (confirmado pelo usuário): vai e volta.
    zigzag: (k, T) => {
        // a onda desce e depois sobe pelo mesmo caminho (feedback do usuário no app): posição em vai-e-volta, ida+volta = 1 ciclo
        const s_ = Math.abs(k.x * KEY_U - KEY_U / 2) + k.row, d = (((s_ - (4 + 5 * bounce(T))) % 9.6) + 9.6) % 9.6;
        const h = 360 * (k.x - (k.row % 2 ? -1 : 1) * T);   // matiz ainda não medido; periódico em T=1
        return d < 1.8 ? px(h, 1 - 0.5 * d / 1.8) : px(h, 0);
    },
    pingpong: (k, T) => { const p = bounce(T * 0.35), d = Math.abs(k.x - p); return d < 0.2 ? px(360 * p, 1 - d / 0.2) : DARK; },  // faixa larga (~7 teclas), vista no vídeo
    'pingpong-two': (k, T) => {
        const p = bounce(T * 0.3) * 0.5, d = Math.min(Math.abs(k.x - p), Math.abs(k.x - (1 - p)));
        return d < 0.25 ? px(360 * p, 1 - d / 0.25) : DARK;
    },
    // Medido no teclado (2026-12-06): passadas em matriz de LED 6x21 (linha 0 e colunas 14..20 sem tecla), 10 passadas por
    // ciclo (T = passadas): linhas da matriz 0,1,2,3,4,5,4,3,2,1; linhas ímpares da direita para a esquerda, pares ao contrário.
    // Cauda de ~4 colunas, cor sorteada por tecla (muda a cada ciclo).
    snake: (k, T) => {
        const pass = Math.floor(T) % 10, phase = fract(T), cyc = Math.floor(T / 10);
        const m = pass <= 5 ? pass : 10 - pass;           // linha da matriz desta passada
        if (k.row + 1 !== m) return DARK;
        // colunas da matriz de LED que a tecla ocupa (teclas largas ocupam várias; sem largura conhecida, só a do centro)
        const lo = k.w ? Math.min(13, Math.floor(k.u0 * 14 / 15)) : Math.min(13, Math.floor(k.x * 15));
        const hi = k.w ? Math.max(lo, Math.min(13, Math.ceil((k.u0 + k.w) * 14 / 15) - 1)) : lo;
        const toLeft = m % 2 === 1, head = toLeft ? 21 - 21 * phase : 21 * phase;
        // coluna da tecla mais perto da cabeça que ainda está atrás dela (a cauda segue a cabeça)
        const col = toLeft ? Math.max(lo, Math.ceil(head)) : Math.min(hi, Math.floor(head));
        if (col < lo || col > hi) return DARK;
        const behind = toLeft ? col - head : head - col;  // colunas atrás da cabeça
        return behind >= 0 && behind < 4 ? px(360 * hash(k.seq + cyc * 13.7), 1 - behind / 4) : DARK;
    },
    // Medido no teclado (2026-12-06, vídeo, velocidade 2: ciclo de 3,0 s = 2,4 em T): ponto no centro (0-0,13) ->
    // disco que cresce até cobrir tudo (0,33) -> o centro apaga e sobra a borda (0,4-0,6) -> o anel converge ao
    // centro (0,6-0,87) -> ponto. Cor por tecla sorteada a cada ciclo. Falta medir a escala nas outras velocidades.
    bomb: (k, T) => {
        const P = 2.4, u = fract(T / P), cyc = Math.floor(T / P);
        const d = Math.hypot(k.x - 0.5, (k.y - 0.5) * 0.5) * 2, R = 1.2, dot = 0.3, ring = 0.3;
        let ri = 0, ro = dot;
        if (u >= 0.13 && u < 0.33) ro = dot + (u - 0.13) / 0.2 * (R - dot);
        else if (u >= 0.33 && u < 0.4) ro = R;
        else if (u >= 0.4 && u < 0.6) { ro = R; ri = (u - 0.4) / 0.2 * (R - ring); }
        else if (u >= 0.6 && u < 0.87) { ro = R - (u - 0.6) / 0.27 * (R - dot); ri = Math.max(0, ro - ring); }
        return d <= ro && d >= ri ? px(360 * hash(k.seq + cyc * 17.3), 1) : DARK;
    },
    // Cada tecla é independente (correlação ~0,01): episódios triangulares de ~1,45 s com amplitude e cor sorteadas,
    // fase própria; só a taxa de episódios cresce com a velocidade (0,18 -> 0,46 por tecla por segundo).
    'fade-cycle': (k, T, c) => {
        const w = 1 / FADE_RATE[spdIdx(c)], u = (c.t + hash(k.seq * 1.37) * w) / w, n = Math.floor(u);
        // um episódio por janela de largura w, começando num instante aleatório dentro dela (nunca se sobrepõem)
        const age = (u - n) * w - hash(k.seq * 2.9 + n * 7.7) * (w - FADE_LEN);
        if (age < 0 || age >= FADE_LEN) return DARK;
        const amp = 0.8 + 0.2 * hash(k.seq * 3.7 + n * 11.1);
        return px(360 * hash(k.seq * 5.3 + n * 17.7), amp * (1 - Math.abs(2 * age / FADE_LEN - 1)));
    },
    // Gotas por coluna: nascem em instantes aleatórios (taxa por velocidade), descem ~0,05 s por linha, cada tecla fica
    // ~0,2 s acesa; cor sorteada por gota.
    rain: (k, T, c) => {
        const col = Math.min(13, Math.floor(k.x * KEY_U)), si = spdIdx(c), w = 1 / RAIN_RATE[si], base = Math.floor(c.t / w);
        let best = DARK;
        for (let n = base - 2; n <= base; n++) {
            const age = c.t - (n * w + hash(col * 7.3 + n * 1.7) * w) - k.row * RAIN_ROW_DELAY[si];
            if (age < 0 || age >= 0.25) continue;
            const v = age < 0.15 ? 1 : 1 - (age - 0.15) / 0.1;
            if (v > best.v) best = px(360 * hash(col * 3.1 + n * 2.3), v);
        }
        return best;
    },
    // segura ~40% da vida e cai linear até apagar
    reactive: react((c) => REACT_LIFE[spdIdx(c)], (k, p, age, c) => {
        if (k.id !== p.id) return 0;
        const L = REACT_LIFE[spdIdx(c)];
        return age < 0.4 * L ? 1 : 1 - (age - 0.4 * L) / (0.6 * L);
    }),
    'reactive-row': react(() => PULSE, (k, p, age) => (k.row === p.row ? (k.id === p.id ? 1 : ROW_GAIN) * pulse(age) : 0)),
    'reactive-cross': react(() => PULSE, (k, p, age) => {
        if (k.id === p.id) return pulse(age);
        if (k.row === p.row) return CROSS_ROW_GAIN * pulse(age);
        return Math.abs(k.x - p.x) < 0.035 ? CROSS_COL_GAIN * pulse(age) : 0;
    }),
    // frente circular (distância em teclas) com largura de pulso de 0,25 s no ponto
    'reactive-wave': react((c) => 20 / WAVE_SPEED[spdIdx(c)] + 0.2, (k, p, age, c) => {
        const d = Math.hypot((k.x - p.x) * KEY_U, (k.y - p.y) * ROWS_U), dt = age - d / WAVE_SPEED[spdIdx(c)];
        return Math.max(0, 1 - Math.abs(dt) / (PULSE / 2));
    }),
};

// "Reativo inverso": tudo aceso (arco-íris parado); a tecla apertada apaga e volta com uma cor aleatória (a do toque).
FX['reactive-inverse'] = (k, T, c) => {
    const base = px(360 * k.x, 1);
    for (const p of c.presses) {
        const age = c.t - p.t0, L = INV_LIFE[spdIdx(c)];
        if (p.id === k.id && age >= 0 && age < L) return {h: p.h, s: 1, v: clamp01(age / L)};  // volta com a cor sorteada do toque
    }
    return base;
};

export const EFFECT_KEYS = Object.keys(FX);

// Quadro de um efeito no instante t (s): uma cor HSV por tecla de `keys`.
export function effectFrame(mode, keys, t, {spd = 3, presses = []} = {}) {
    const fx = FX[mode];
    if (!fx) throw new Error(`efeito sem simulação: ${mode}`);
    const sp = SPEED_FACTORS[Math.min(4, Math.max(0, spd))];
    const ctx = {t, sp, spd: Math.min(4, Math.max(0, spd)), presses};
    const P = MEASURED_PERIODS[mode], i = Math.min(4, Math.max(0, spd));
    const T = P ? t * NOMINAL_T[mode] / P[i] : t * sp;
    return keys.map((k) => fx(k, T, ctx));
}

function hsvToRgb({h, s, v}) {
    const f = (n) => { const k = (n + h / 60) % 6; return v * (1 - s * Math.max(0, Math.min(k, 4 - k, 1))); };
    return [f(5), f(3), f(1)].map((x) => Math.round(x * 255));
}

// Cor CSS do brilho da tecla; brilho da UI (1..4) escala o alpha como no preview estático (visual.md §4).
export function toCss(c, bri) {
    if (c.v < 0.04) return 'transparent';
    const [r, g, b] = hsvToRgb(c);
    return `rgba(${r},${g},${b},${((0.15 + bri * 0.2) * Math.min(1, c.v)).toFixed(2)})`;
}
