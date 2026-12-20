// Contas puras da timeline (sem DOM): escala de tempo ↔ pixels, régua, encaixe e zoom. Testadas em node.
export const MIN_PPS = 20, MAX_PPS = 800;   // pixels por segundo
const STEPS = [0.05, 0.1, 0.25, 0.5, 1, 2, 5, 10, 30, 60];
const MIN_LABEL_GAP = 64;                    // px mínimos entre dois números da régua

export const clampPps = (v) => Math.max(MIN_PPS, Math.min(MAX_PPS, v));
// Ajusta o loop inteiro à largura (com 40px de folga para a agulha e os losangos das pontas).
export const fitPps = (duration, width) => clampPps((width - 40) / Math.max(duration, 0.001));
export const tickStep = (pps) => STEPS.find((s) => s * pps >= MIN_LABEL_GAP) ?? STEPS[STEPS.length - 1];

export const formatTime = (t) => `${String(Math.round(t * 100) / 100).replace('.', ',')} s`;

// Marcas da régua de 0 a `end`: principais (com rótulo) a cada passo e secundárias a cada quarto de passo, se couberem (8px).
export function rulerTicks(end, pps) {
    const step = tickStep(pps), minor = step / 4, out = [];
    const showMinor = minor * pps >= 8;
    for (let i = 0; i * minor <= end + 1e-9; i++) {
        const t = Math.round(i * minor * 1e6) / 1e6, major = i % 4 === 0;
        if (!major && !showMinor) continue;
        out.push(major ? {t, major, label: formatTime(t).replace(' s', '')} : {t, major});
    }
    return out;
}

// Tempo encaixado no quadro (1/fps) ou livre (ms); sempre dentro de 0..end.
export function snapTime(t, fps, free, end) {
    const v = free ? Math.round(t * 1000) / 1000 : Math.round(Math.round(t * fps) / fps * 10000) / 10000;
    return Math.max(0, Math.min(end, v));
}
