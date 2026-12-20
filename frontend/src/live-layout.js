// Moldura do Live mode (estilo editor de vídeo): divisores arrastáveis entre galeria, preview, inspetor e timeline, abas do inspetor e
// seções que recolhem. Os tamanhos, a aba e o que está recolhido ficam lembrados (localStorage do app): é preferência da tela, não dado do projeto.
import {$} from './ui.js';
import {app} from './store.js';
import {fitLiveKb} from './live-preview.js';
import {isCompact} from './compact.js';

const KEY = 'k500gui.live.layout';
export const DEFAULTS = {wL: 240, wR: 400, hB: 300};
// Limites: cada painel tem um mínimo útil e nunca come o preview (que precisa de 320 de largura e 180 de altura).
export const LIMITS = {wL: [160, 420], wR: [300, 640], hB: [160, 520]};
const PREVIEW_MIN = {w: 320, h: 180};
const STEP = 16;

let prefs = {...DEFAULTS, tab: 'edit', fold: {}};
const load = () => { try { return JSON.parse(localStorage.getItem(KEY) || '{}'); } catch { return {}; } };
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(prefs)); } catch { /* sem armazenamento: só não lembra */ } };

// O maior valor que cabe sem espremer o preview, dado o tamanho atual da janela e dos outros painéis.
function maxOf(name) {
    const v = $('liveView'), main = $('liveMain'), [lo, hi] = LIMITS[name];
    if (name === 'hB') return Math.max(lo, Math.min(hi, v.clientHeight - $('liveTop').offsetHeight - 5 - PREVIEW_MIN.h));
    const other = name === 'wL' ? prefs.wR : prefs.wL;
    return Math.max(lo, Math.min(hi, main.clientWidth - other - 10 - PREVIEW_MIN.w));
}
const clamp = (name, v) => Math.round(Math.max(LIMITS[name][0], Math.min(maxOf(name), v)));

export function setSize(name, value, persist = true) {
    prefs[name] = clamp(name, value);
    $('liveView').style.setProperty('--' + name, prefs[name] + 'px');
    const sp = document.querySelector(`[data-split="${{wL: 'L', wR: 'R', hB: 'B'}[name]}"]`);
    if (sp) { sp.setAttribute('aria-valuenow', prefs[name]); sp.setAttribute('aria-valuemin', LIMITS[name][0]); sp.setAttribute('aria-valuemax', LIMITS[name][1]); }
    if (persist) save();
    if (app.view === 'live') fitLiveKb();
}
export const sizes = () => ({wL: prefs.wL, wR: prefs.wR, hB: prefs.hB});

export function setInspectorTab(tab) {
    prefs.tab = tab === 'file' || tab === 'layer' ? tab : 'edit';
    for (const b of document.querySelectorAll('[data-insp]')) {
        const on = b.dataset.insp === prefs.tab;
        b.setAttribute('aria-selected', String(on));
        b.className = 'cursor-pointer rounded-t-md border border-b-0 px-3 py-1.5 text-[12px] ' + (on ? 'border-line bg-win font-semibold text-ink' : 'border-transparent text-muted hover:text-ink');
    }
    for (const p of document.querySelectorAll('[data-pane]')) p.style.display = p.dataset.pane === prefs.tab ? 'flex' : 'none';
    save();
}

function setFolded(el, folded, persist = true) {
    el.toggleAttribute('data-folded', folded);
    const caret = el.firstElementChild?.querySelector('[data-caret]');
    if (caret) caret.textContent = folded ? '▸' : '▾';
    caret?.setAttribute('aria-expanded', String(!folded));
    if (persist) { prefs.fold[el.id] = folded; save(); }
    // acordeão: abrir um cartão recolhe os irmãos (um só aberto por vez, sem rolagem para achar o resto)
    if (!folded && persist) for (const o of el.parentElement.querySelectorAll(':scope > [data-fold]')) if (o !== el && !o.hasAttribute('data-folded')) setFolded(o, true, persist);
}

// Altura da aba = janela menos a barra de abas: o Live mode ocupa a tela toda e cada painel rola por dentro.
export function fitLiveView() {
    const v = $('liveView');
    if (v.style.display === 'none') return;   // escondida não tem medida: limitar agora esmagaria tudo ao mínimo
    if (isCompact()) { v.style.height = Math.max(0, innerHeight - $('tabs').offsetHeight) + 'px'; return; }   // janela pequena: abas, cada uma ocupa a janela
    v.style.height = Math.max(360, innerHeight - $('tabs').offsetHeight) + 'px';
    for (const n of ['wL', 'wR', 'hB']) setSize(n, prefs[n], false);   // a janela mudou: reaplica os limites
}

export function bindLayout() {
    prefs = {...prefs, ...load(), fold: {...(load().fold || {})}};
    // divisores: arrastar, teclado e duplo clique (volta ao padrão)
    let drag = null;
    const where = (name, e) => {
        const main = $('liveMain').getBoundingClientRect(), view = $('liveView').getBoundingClientRect();
        if (name === 'wL') return e.clientX - main.left;
        if (name === 'wR') return main.right - e.clientX;
        return view.bottom - e.clientY - 5;
    };
    const NAME = {L: 'wL', R: 'wR', B: 'hB'};
    for (const sp of document.querySelectorAll('[data-split]')) {
        const name = NAME[sp.dataset.split];
        sp.addEventListener('pointerdown', (e) => { if (e.button > 0) return; e.preventDefault(); drag = name; document.body.style.userSelect = 'none'; });
        sp.addEventListener('dblclick', () => setSize(name, DEFAULTS[name]));
        sp.addEventListener('keydown', (e) => {
            const grow = name === 'hB' ? 'ArrowUp' : name === 'wL' ? 'ArrowRight' : 'ArrowLeft', shrink = name === 'hB' ? 'ArrowDown' : name === 'wL' ? 'ArrowLeft' : 'ArrowRight';
            if (e.key !== grow && e.key !== shrink && e.key !== 'Enter') return;
            e.preventDefault();
            if (e.key === 'Enter') setSize(name, DEFAULTS[name]);
            else setSize(name, prefs[name] + (e.key === grow ? 1 : -1) * (e.shiftKey ? STEP * 4 : STEP));
        });
    }
    document.addEventListener('pointermove', (e) => { if (drag) setSize(drag, where(drag, e), false); });
    const end = () => { if (!drag) return; drag = null; document.body.style.userSelect = ''; save(); };
    document.addEventListener('pointerup', end); document.addEventListener('pointercancel', end);
    // abas do inspetor
    for (const b of document.querySelectorAll('[data-insp]')) b.onclick = () => setInspectorTab(b.dataset.insp);
    // seções que recolhem: clicar no cabeçalho (fora dos controles) alterna
    for (const el of document.querySelectorAll('[data-fold]')) {
        const head = el.firstElementChild;
        head.classList.add('cursor-pointer');

        (head.firstElementChild ?? head).insertAdjacentHTML('afterbegin', '<button type="button" data-caret class="mr-1 inline-block w-4 cursor-pointer border-0 bg-transparent p-0 text-muted" aria-label="Recolher ou expandir a seção">▾</button>');
        head.querySelector('[data-caret]').onclick = () => setFolded(el, !el.hasAttribute('data-folded'));
        head.addEventListener('click', (e) => { if (!e.target.closest('button,input,select,label,a')) setFolded(el, !el.hasAttribute('data-folded')); });
        setFolded(el, !!prefs.fold[el.id], false);
    }
    for (const p of new Set([...document.querySelectorAll('[data-fold]')].map((e) => e.parentElement))) {   // preferência antiga com vários abertos: fica o primeiro
        const open = [...p.querySelectorAll(':scope > [data-fold]')].filter((e) => !e.hasAttribute('data-folded'));
        for (const e of open.slice(1)) setFolded(e, true, false);
    }
    for (const n of ['wL', 'wR', 'hB']) $('liveView').style.setProperty('--' + n, prefs[n] + 'px');   // valores lembrados, sem limitar: a aba ainda está escondida
    setInspectorTab(prefs.tab);
    window.addEventListener('resize', () => { if (app.view === 'live') fitLiveView(); });
    new ResizeObserver(() => { if (app.view === 'live') fitLiveKb(); }).observe($('livePreview'));
}
