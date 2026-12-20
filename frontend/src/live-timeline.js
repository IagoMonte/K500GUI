// Timeline do editor (estilo editor de vídeo): régua com a agulha, uma trilha por layer alinhada ao cabeçalho dela (live-layers.js) e
// os quadros como losangos na posição do tempo. Clicar na régua ou na trilha move a agulha; clicar num losango escolhe o quadro (e a
// layer); arrastar muda o tempo dele; Ctrl+roda dá zoom. As contas de escala estão em timeline-math.js (testadas em node).
import {$} from './ui.js';
import {app} from './store.js';
import {loopTime} from './livemode.js';
import {setFrameTime} from './framedit.js';
import {rulerTicks, snapTime, fitPps, clampPps, formatTime, MIN_PPS} from './timeline-math.js';
import {syncLive, paintLive} from './live-preview.js';

const ZKEY = 'k500gui.live.pps';
export const ORIGIN = 12;                // folga à esquerda do tempo 0 (o primeiro losango não pode ficar sob o cabeçalho)
const HEAD_W = 250, PAD = 40;           // coluna dos cabeçalhos e folga à direita do fim do loop
let pps = 120, ctx = {edDo: () => {}, selectLayer: () => {}, edGoto: () => {}, pick: () => {}};
let drag = null, sigRuler = '';
export const getPps = () => pps;
const loadPps = () => { const v = +localStorage.getItem(ZKEY); return v > 0 ? clampPps(v) : 120; };

const mode = () => app.live.mode;
const endOf = () => { const m = mode(); return Math.max(m.duration, ...m.layers.flatMap((l) => (l.type === 'frames' ? l.frames.map((f) => f.t) : [0]))); };
const xOf = (t) => ORIGIN + t * pps;
const lanes = () => [...$('tlLanes').querySelectorAll('[data-lane]')];

export function setZoom(v, anchorX) {
    const sc = $('tlScroll'), old = pps;
    pps = clampPps(v);
    try { localStorage.setItem(ZKEY, String(pps)); } catch { /* sem armazenamento: só não lembra */ }
    if (anchorX !== undefined) { const t = (sc.scrollLeft + anchorX - ORIGIN) / old; renderTimeline(); sc.scrollLeft = Math.max(0, ORIGIN + t * pps - anchorX); } else renderTimeline();
}
export function fitZoom() {
    if (!mode()) return;
    setZoom(fitPps(mode().duration, $('tlScroll').clientWidth - HEAD_W));
    $('tlScroll').scrollLeft = 0;
}

// Tempo sob o ponteiro, em segundos, a partir da área das trilhas.
const timeAt = (clientX) => Math.max(0, (clientX - $('tlLanes').getBoundingClientRect().left - ORIGIN) / pps);

function seek(t) {
    const {live} = app;
    live.t = Math.min(t, mode().duration - 1e-6); live.playing = false; syncLive(); paintLive(); updatePlayhead();
}

export function updatePlayhead() {
    const m = mode(), ph = $('tlPlayhead');
    if (!m || !ph) return;
    ph.style.left = xOf(loopTime(app.live.t, m.duration)) + 'px';
}

// Rola o que precisar para o quadro atual aparecer na janela da timeline.
export function revealTime(t) {
    const sc = $('tlScroll'), x = xOf(t), left = sc.scrollLeft, w = sc.clientWidth - HEAD_W;
    if (x < left + 12) sc.scrollLeft = Math.max(0, x - 40); else if (x > left + w - 24) sc.scrollLeft = x - w + 60;
}

function drawRuler(end) {
    const sig = `${pps}|${end}|${mode().duration}`;
    if (sig === sigRuler) return;
    sigRuler = sig;
    const r = $('tlRuler');
    r.textContent = '';
    const d = mode().duration;
    for (const t of rulerTicks(end, pps)) {
        const tick = document.createElement('div');
        tick.className = 'absolute bottom-0 border-l ' + (t.major ? 'h-3 border-muted' : 'h-1.5 border-line');
        tick.style.left = xOf(t.t) + 'px';
        r.append(tick);
        if (t.label !== undefined) r.append(Object.assign(document.createElement('span'), {textContent: t.label, className: 'pointer-events-none absolute top-0.5 text-[12px] text-muted', style: `left:${xOf(t.t) + 3}px`}));
    }
    if (end > d) {   // depois do fim do loop: faixa apagada
        const out = document.createElement('div');
        out.className = 'pointer-events-none absolute inset-y-0 bg-black/40';
        out.style.left = xOf(d) + 'px'; out.style.width = (end - d) * pps + PAD + 'px';
        r.append(out);
    }
}

// Janela de tempo visível (com folga dos dois lados): só os quadros dentro dela viram losangos. Com milhares de quadros desenhar todos
// custaria mais que a própria edição.
const SLACK = 240;   // px
function visibleRange() {
    const sc = $('tlScroll'), x0 = sc.scrollLeft - SLACK, x1 = sc.scrollLeft + Math.max(sc.clientWidth - HEAD_W, 0) + SLACK;
    return [(x0 - ORIGIN) / pps, (x1 - ORIGIN) / pps];
}
// Primeiro índice com t >= alvo (quadros ordenados).
function lowerBound(frames, t) {
    let lo = 0, hi = frames.length;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (frames[mid].t < t) lo = mid + 1; else hi = mid; }
    return lo;
}

export function renderTimeline() {
    const m = mode();
    if (!m) return;
    const {ed} = app, end = endOf(), width = Math.ceil(xOf(end)) + PAD;
    $('tlGrid').style.setProperty('--tlW', width + 'px');
    $('tlZoomV').textContent = Math.round(pps) + ' px/s';
    $('tlZoomV').parentElement.title = 'Zoom: ' + $('tlZoomV').textContent;   // sem número solto na tela: só no tooltip (e para leitor de tela)
    $('tlZoomOut').disabled = pps <= MIN_PPS;
    drawRuler(end);
    const box = $('tlLanes'), ph = $('tlPlayhead'), n = m.layers.length, [tMin, tMax] = visibleRange();
    for (const el of box.querySelectorAll('[data-lane]')) el.remove();
    for (let d = 0; d < n; d++) {   // a de cima da tela é a última da lista, como no cabeçalho
        const i = n - 1 - d, L = m.layers[i], cur = i === ed.layer;
        const lane = document.createElement('div');
        lane.dataset.lane = i;
        lane.className = 'relative h-8 border-b border-line ' + (cur ? 'bg-accent-soft' : 'bg-win') + (L.hidden ? ' opacity-50' : '');
        if (L.type === 'formula') {
            lane.append(Object.assign(document.createElement('div'), {className: 'pointer-events-none absolute inset-y-1.5 rounded-sm border border-line bg-input/60', style: `left:${ORIGIN}px;width:${m.duration * pps}px`, title: 'Layer de fórmula: ocupa o loop inteiro'}));
        } else {
            const from = lowerBound(L.frames, tMin), fsel = cur ? new Set(ed.fsel) : null;
            for (let k = from; k < L.frames.length && L.frames[k].t <= tMax; k++) {
                const f = L.frames[k], sel = cur && fsel.has(k), now = cur && k === ed.frame;
                const dm = document.createElement('button');
                dm.dataset.frame = k; dm.dataset.layer = i; dm.tabIndex = -1;
                dm.title = `Quadro ${k + 1} · ${formatTime(f.t)}`;
                dm.setAttribute('aria-label', `Quadro ${k + 1} da layer ${L.name}, em ${formatTime(f.t)}`);
                dm.className = 'absolute top-1/2 size-3 -translate-x-1/2 -translate-y-1/2 rotate-45 cursor-grab border ' +
                    (now ? 'z-10 border-white bg-accent' : sel ? 'z-10 border-accent bg-accent-soft' : 'border-line bg-muted hover:bg-ink');
                dm.style.left = xOf(f.t) + 'px';
                lane.append(dm);
            }
        }
        box.insertBefore(lane, ph);
    }
    updatePlayhead();
}

// Pressionar num losango: Shift seleciona o intervalo e Ctrl soma/tira (sem arrastar); sem modificador escolhe o quadro e deixa arrastar.
function startDrag(e, layer, frame) {
    const {ed} = app;
    drag = null;
    if (layer !== ed.layer) ctx.selectLayer(layer);
    if (e.shiftKey) {
        const a = Math.min(ed.frame, frame), b = Math.max(ed.frame, frame);
        ed.fsel = Array.from({length: b - a + 1}, (_, k) => a + k); ctx.pick();
    } else if (e.ctrlKey || e.metaKey) {
        const has = ed.fsel.includes(frame), next = has ? ed.fsel.filter((k) => k !== frame) : [...ed.fsel, frame].sort((p, q) => p - q);
        ed.fsel = next.length ? next : [ed.frame]; ctx.pick();
    } else {
        ctx.edGoto(frame);
        drag = {x0: e.clientX, active: false};
    }
}

function dragMove(e) {
    if (!drag) return;
    if (!drag.active) { if (Math.abs(e.clientX - drag.x0) < 3) return; drag.active = true; }
    const m = mode(), t = snapTime(timeAt(e.clientX), m.fps, e.altKey, m.duration - 0.01);
    ctx.edDo((mm, l) => setFrameTime(mm, l, app.ed.frame, t), 'time');   // o quadro segue o ponteiro e a lista se reordena
}
function dragEnd() { drag = null; }

export function bindTimeline({edDo, selectLayer, edGoto, pick}) {
    ctx = {edDo, selectLayer, edGoto, pick};
    pps = loadPps();
    const lanesEl = $('tlLanes'), ruler = $('tlRuler');
    // losangos: escolher/arrastar. Faixa vazia: escolhe a layer e leva a agulha.
    lanesEl.addEventListener('pointerdown', (e) => {
        if (e.button > 0) return;
        const dm = e.target.closest('[data-frame]');
        if (dm) { e.preventDefault(); startDrag(e, +dm.dataset.layer, +dm.dataset.frame); return; }
        const lane = e.target.closest('[data-lane]');
        if (!lane) return;
        const i = +lane.dataset.lane;
        if (i !== app.ed.layer) selectLayer(i);
        seek(timeAt(e.clientX));
        drag = {scrub: true};
    });
    let scrubbing = false;
    ruler.addEventListener('pointerdown', (e) => { if (e.button > 0) return; e.preventDefault(); scrubbing = true; seek(timeAt(e.clientX)); });
    document.addEventListener('pointermove', (e) => {
        if (scrubbing || drag?.scrub) seek(timeAt(e.clientX));
        else dragMove(e);
    });
    const end = () => { scrubbing = false; dragEnd(); };
    document.addEventListener('pointerup', end); document.addEventListener('pointercancel', end);
    // rolar a timeline traz outros quadros para a janela
    let raf = 0;
    $('tlScroll').addEventListener('scroll', () => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; if (mode()) renderTimeline(); }); });
    // zoom
    $('tlZoomIn').onclick = () => setZoom(pps * 1.25, ($('tlScroll').clientWidth - HEAD_W) / 2);
    $('tlZoomOut').onclick = () => setZoom(pps / 1.25, ($('tlScroll').clientWidth - HEAD_W) / 2);
    $('tlFit').onclick = fitZoom;
    $('tlScroll').addEventListener('wheel', (e) => {
        if (!e.ctrlKey) return;
        e.preventDefault();
        setZoom(pps * (e.deltaY < 0 ? 1.15 : 1 / 1.15), e.clientX - $('tlScroll').getBoundingClientRect().left - HEAD_W);
    }, {passive: false});
}
