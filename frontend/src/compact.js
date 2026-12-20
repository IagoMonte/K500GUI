// Janela pequena (largura ≤1100px ou altura <640px): em vez de rolar a página, cada área vira uma aba (perfil: Teclado,
// Macros, Luz; Live: Preview, Editar, Timeline, Galeria). Só mexe em atributos do <html>; o CSS (style.css) faz o resto.
import {$} from './ui.js';

const root = document.documentElement;
export const isCompact = () => innerWidth <= 1100 || innerHeight < 640;

export function applyCompact() {
    if (isCompact()) root.dataset.compact = ''; else delete root.dataset.compact;
}

const mark = () => {
    for (const b of document.querySelectorAll('[data-ptab-btn]')) b.setAttribute('aria-pressed', String(b.dataset.ptabBtn === root.dataset.ptab));
    for (const b of document.querySelectorAll('[data-ltab-btn]')) b.setAttribute('aria-pressed', String(b.dataset.ltabBtn === root.dataset.ltab));
};

// refit: refaz as medidas que dependem de a área estar visível (escala do teclado, timeline).
export function bindCompact(refit) {
    root.dataset.ptab = 'keyboard'; root.dataset.ltab = 'preview';
    for (const b of document.querySelectorAll('[data-ptab-btn]')) b.onclick = () => { root.dataset.ptab = b.dataset.ptabBtn; mark(); refit(); };
    for (const b of document.querySelectorAll('[data-ltab-btn]')) b.onclick = () => { root.dataset.ltab = b.dataset.ltabBtn; mark(); refit(); };
    window.addEventListener('resize', () => { applyCompact(); refit(); });
    applyCompact(); mark();
}
