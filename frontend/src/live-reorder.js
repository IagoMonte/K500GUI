// Reordenar os quadros arrastando as miniaturas (ou Alt+←/→ com a miniatura focada). O conteúdo do quadro muda de lugar e os
// tempos ficam onde estão (framedit.js › moveFrame). A faixa é redesenhada a cada edição, então os ouvintes ficam na faixa
// (que não é recriada) e no document; durante o arrasto só se mexe em classes, nunca nos elementos.
import {$} from './ui.js';
import {moveFrame} from './framedit.js';

const THRESHOLD = 6;   // abaixo disso é um clique (seleciona o quadro), não um arrasto
const EDGE = 36;       // perto da borda da faixa ela rola sozinha
let edDo = () => {}, drag = null, swallowClick = false;
const thumbs = () => [...$('edStrip').children];

// Posição de destino = miniatura de centro mais próximo do ponteiro.
function nearest(x) {
    let best = 0, dist = Infinity;
    thumbs().forEach((t, i) => {
        const r = t.getBoundingClientRect(), d = Math.abs(x - (r.left + r.width / 2));
        if (d < dist) { dist = d; best = i; }
    });
    return best;
}
function mark(to) {
    thumbs().forEach((t, i) => {
        t.classList.toggle('opacity-40', drag !== null && i === drag.from && drag.active);
        t.classList.toggle('outline-2', drag !== null && drag.active && i === to && to !== drag.from);
        t.classList.toggle('outline-accent', drag !== null && drag.active && i === to && to !== drag.from);
    });
}
function move(e) {
    if (!drag) return;
    if (!drag.active) {
        if (Math.abs(e.clientX - drag.x0) < THRESHOLD) return;
        drag.active = true;
    }
    const strip = $('edStrip'), r = strip.getBoundingClientRect();
    if (e.clientX < r.left + EDGE) strip.scrollLeft -= 12; else if (e.clientX > r.right - EDGE) strip.scrollLeft += 12;
    drag.to = nearest(e.clientX);
    mark(drag.to);
}
function end() {
    if (!drag) return;
    const {from, to, active} = drag;
    drag = null;
    if (!active) return;
    swallowClick = true;            // o clique que o navegador dispara depois de soltar não deve selecionar nada
    setTimeout(() => { swallowClick = false; }, 0);
    mark(-1);
    if (to !== from) edDo((m, l) => moveFrame(m, l, from, to), 'move');
}

export function bindReorder(applyEdit) {
    edDo = applyEdit;
    const strip = $('edStrip');
    strip.addEventListener('pointerdown', (e) => {
        const t = e.target.closest('[data-frame]');
        if (!t || e.button > 0 || e.shiftKey || e.ctrlKey || e.metaKey) return;   // com modificador é seleção de quadros, não arrasto
        drag = {from: +t.dataset.frame, to: +t.dataset.frame, x0: e.clientX, active: false};
        e.preventDefault();         // sem isso o navegador começa a selecionar texto/arrastar a imagem
    });
    strip.addEventListener('click', (e) => { if (swallowClick) { e.stopImmediatePropagation(); e.preventDefault(); } }, true);
    strip.addEventListener('keydown', (e) => {
        const t = e.target.closest('[data-frame]');
        if (!t || !e.altKey || (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight')) return;
        e.preventDefault();
        const from = +t.dataset.frame, to = from + (e.key === 'ArrowRight' ? 1 : -1);
        if (to < 0 || to >= thumbs().length) return;
        edDo((m, l) => moveFrame(m, l, from, to), 'move');
        requestAnimationFrame(() => thumbs()[to]?.focus());   // a faixa foi redesenhada: devolve o foco ao quadro movido
    });
    document.addEventListener('pointermove', move);
    document.addEventListener('pointerup', end);
    document.addEventListener('pointercancel', end);
}
