// Cartão Gradiente do editor de quadros: barra com paradas de cor (clicar adiciona, arrastar move) e ângulo. Aplica ao vivo no
// quadro atual, nas teclas selecionadas (ou em todas, se não houver seleção). A lógica (cores, ângulo) é de framedit.js.
import {$} from './ui.js';
import {app} from './store.js';
import {setKeyMap, gradientColors, addStopAt, gradientFrames, setFrames, framesLayerIndex} from './framedit.js';
import {ask} from './modal.js';
import {syncLive} from './live-preview.js';

let edDo = () => {};
const byPos = (a, b) => a.pos - b.pos;
const clamp01 = (v) => Math.max(0, Math.min(1, v));
const round3 = (v) => Math.round(v * 1000) / 1000;
const grad = () => app.ed.grad;
// Qualquer seleção vale só para ela; sem seleção, o teclado todo.
const targets = () => (app.ed.sel.length ? app.ed.sel : app.live.keys.map((k) => k.id));

// Parado: pinta o quadro atual. Deslizar/Girar: gera os quadros do loop inteiro (substitui os da camada), logo depois da última mexida.
let timer = 0;
function apply() {
    const {ed, live} = app, g = grad();
    if (g.motion === 'none') { edDo((m, l) => setKeyMap(m, l, ed.frame, gradientColors(live.keys, targets(), g.stops, g.angle, g.bri)), 'grad'); return; }
    clearTimeout(timer);
    timer = setTimeout(generate, 80);   // arrastar uma parada gera muitos pedidos: só o último vira quadros
}
const layerFrames = () => { const m = app.live.mode, l = m ? framesLayerIndex(m) : -1; return l >= 0 ? m.layers[l].frames : null; };
async function generate() {
    const {ed, live} = app, g = grad(), cur = layerFrames();
    // Gerar apaga os quadros da camada: se há coisa que não foi o próprio gradiente que fez, pergunta antes.
    const hasWork = cur && (cur.length > 1 || Object.keys(cur[0].keys).length > 0);
    if (hasWork && JSON.stringify(cur) !== g.last) {
        const c = await ask('Gerar o gradiente em movimento?', `Isso substitui os ${cur.length} quadro(s) desta camada pelos quadros do gradiente. As teclas fora da seleção ficam como estão no quadro atual. Ctrl+Z desfaz.`, ['Gerar', 'Cancelar']);
        if (c !== 'Gerar') { g.motion = 'none'; renderGradient(); return; }
    }
    edDo((m, l) => {
        const L = m.layers[l], now = L.frames[Math.min(ed.frame, L.frames.length - 1)], ids = targets();
        const fixed = Object.fromEntries(Object.entries(now.keys).filter(([id]) => !ids.includes(id)));
        const count = Math.max(8, Math.min(60, Math.round(m.duration * 12)));   // ~12 quadros por segundo de loop
        return setFrames(m, l, gradientFrames({keys: live.keys, ids, stops: g.stops, angle: g.angle, motion: g.motion, cycles: g.cycles, reverse: g.reverse, count, duration: m.duration, fixed, brightness: g.bri}));
    }, 'grad');
    g.last = JSON.stringify(layerFrames());
    if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) { live.playing = true; syncLive(); }   // é para ver andar
}

// Os botões das paradas são reaproveitados (um por parada, na ordem da lista): recriá-los no meio do arrasto soltaria o ponteiro.
export function renderGradient() {
    const g = grad(), box = $('edGradStops'), n = g.stops.length;
    while (box.children.length > n) box.lastElementChild.remove();
    while (box.children.length < n) box.append(makeHandle());
    g.stops.forEach((s, i) => {
        const h = box.children[i];
        h.style.left = s.pos * 100 + '%';
        h.style.background = s.color;
        h.classList.toggle('outline-2', s === g.sel);
        h.classList.toggle('z-10', s === g.sel);
        h.setAttribute('aria-label', `Parada ${i + 1} de ${n}, em ${Math.round(s.pos * 100)}%`);
        h.setAttribute('aria-pressed', String(s === g.sel));
    });
    const sorted = [...g.stops].sort(byPos);
    $('edGradStrip').style.background = `linear-gradient(90deg, ${sorted.map((s) => `${s.color} ${s.pos * 100}%`).join(', ')})`;
    if (g.sel) $('edGradColor').value = g.sel.color;
    $('edGradDel').disabled = n <= 2;
    $('edGradBri').value = g.bri; $('edGradBriV').textContent = g.bri + '%';
    $('edGradMotion').value = g.motion;
    $('edGradCycles').disabled = $('edGradRev').disabled = g.motion === 'none';
    if (document.activeElement !== $('edGradCycles')) $('edGradCycles').value = g.cycles;
    $('edGradRev').checked = g.reverse;
    $('edGradArrow').style.transform = `rotate(${g.angle}deg)`;
    if (document.activeElement !== $('edGradAngleN')) $('edGradAngleN').value = g.angle;
    $('edGradAngle').value = g.angle;
    const sel = app.ed.sel.length;
    $('edGradTarget').textContent = sel === 0 ? 'todas as teclas' : sel === 1 ? '1 tecla selecionada' : `${sel} teclas selecionadas`;
}

// Arrasto: os ouvintes ficam no document (o ponteiro sai do botão enquanto se arrasta) e só existe um arrasto por vez.
let drag = null;
function makeHandle() {
    const h = document.createElement('button');
    h.className = 'absolute top-0 h-[20px] w-[14px] -translate-x-1/2 cursor-grab rounded-b-md border border-line outline-white outline-offset-1 touch-none';
    h.onpointerdown = (e) => {
        const g = grad(), stop = g.stops[[...$('edGradStops').children].indexOf(h)];
        if (!stop || e.button > 0) return;
        e.preventDefault(); e.stopPropagation();
        g.sel = stop; drag = stop;
        renderGradient();
    };
    h.onfocus = () => { const g = grad(), stop = g.stops[[...$('edGradStops').children].indexOf(h)]; if (stop && g.sel !== stop) { g.sel = stop; $('edGradColor').value = stop.color; [...$('edGradStops').children].forEach((x) => x.setAttribute('aria-pressed', String(x === h))); } };
    h.onkeydown = (e) => {
        const g = grad(), i = [...$('edGradStops').children].indexOf(h), stop = g.stops[i];
        if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
            e.preventDefault();
            stop.pos = round3(clamp01(stop.pos + (e.key === 'ArrowRight' ? 1 : -1) * (e.shiftKey ? 0.1 : 0.01)));
            g.sel = stop; g.stops.sort(byPos); renderGradient(); apply();
            $('edGradStops').children[g.stops.indexOf(stop)].focus();
        } else if ((e.key === 'Delete' || e.key === 'Backspace') && g.stops.length > 2) { e.preventDefault(); removeSelected(stop); }
    };
    return h;
}
function dragMove(e) {
    if (!drag) return;
    const r = $('edGradStrip').getBoundingClientRect(), pos = round3(clamp01((e.clientX - r.left) / r.width));
    if (drag.pos === pos) return;
    drag.pos = pos;
    renderGradient(); apply();
}
function dragEnd() {
    if (!drag) return;
    drag = null;
    grad().stops.sort(byPos);   // só ao soltar: reordenar no arrasto trocaria qual botão o ponteiro segura
    renderGradient();
}

function removeSelected(stop = grad().sel) {
    const g = grad();
    if (g.stops.length <= 2) return;
    const i = g.stops.indexOf(stop);
    g.stops.splice(i, 1);
    g.sel = g.stops[Math.min(i, g.stops.length - 1)];
    renderGradient(); apply();
}

export function bindGradient(applyEdit) {
    edDo = applyEdit;
    $('edGradStrip').onpointerdown = (e) => {   // clique na barra: parada nova, já com a cor que a barra tem ali
        const g = grad(), r = $('edGradStrip').getBoundingClientRect(), r3 = addStopAt(g.stops, round3(clamp01((e.clientX - r.left) / r.width)));
        g.stops = r3.stops; g.sel = g.stops[r3.index];
        renderGradient(); apply();
    };
    document.addEventListener('pointermove', dragMove);
    document.addEventListener('pointerup', dragEnd);
    document.addEventListener('pointercancel', dragEnd);
    $('edGradColor').oninput = (e) => { const g = grad(); g.sel.color = e.target.value; renderGradient(); apply(); };
    $('edGradDel').onclick = () => removeSelected();
    $('edGradMotion').onchange = (e) => { grad().motion = e.target.value; renderGradient(); if (grad().motion !== 'none') apply(); };
    $('edGradCycles').onchange = (e) => { grad().cycles = Math.max(1, Math.min(4, Math.round(+e.target.value) || 1)); renderGradient(); apply(); };
    $('edGradRev').onchange = (e) => { grad().reverse = e.target.checked; renderGradient(); apply(); };
    const angle = (v) => { const g = grad(); g.angle = ((Math.round(+v) % 360) + 360) % 360; renderGradient(); apply(); };
    $('edGradBri').oninput = (e) => { grad().bri = Math.max(0, Math.min(100, Math.round(+e.target.value))); renderGradient(); apply(); };
    $('edGradAngle').oninput = (e) => angle(e.target.value);
    $('edGradAngleN').onchange = (e) => angle(e.target.value);
    const g = grad();
    g.sel = g.stops[0];
}
