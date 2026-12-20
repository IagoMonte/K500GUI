// Utilitários de DOM usados por vários módulos.
export const $ = (id) => document.getElementById(id);

// Traz o item para dentro da faixa rolável. scrollIntoView rolaria a página junto a cada redesenho.
export function revealInStrip(strip, item) {
    if (!item) return;
    const s = strip.getBoundingClientRect(), i = item.getBoundingClientRect();
    if (i.left < s.left) strip.scrollLeft -= s.left - i.left;
    else if (i.right > s.right) strip.scrollLeft += i.right - s.right;
}

// Classes Tailwind reutilizadas (equivalem às classes do mockup.html).
export const BTN_SM = 'cursor-pointer rounded-md border border-line bg-input px-2 py-[3px] text-[12px] text-ink';
export const TAB = 'cursor-pointer whitespace-nowrap rounded-t-lg border border-b-0 px-4 py-2';
export const KEY = 'relative flex h-[38px] w-[calc(38px*var(--w,1)+4px*(var(--w,1)-1))] cursor-pointer select-none items-start justify-start rounded-[5px] border border-black bg-key-top px-[5px] py-1 text-[10px] text-key-text shadow-[inset_0_-3px_0_rgba(0,0,0,.35),0_0_8px_var(--glow,transparent)] hover:brightness-125';

// Roda fn (que refaz o DOM) e devolve o foco ao equivalente do elemento que o tinha: o mesmo id, a mesma tecla
// (data-k) ou o n-ésimo irmão do mesmo tipo dentro do ancestral com id. Sem isso o Tab recomeça do topo a cada redesenho.
export function keepFocus(fn) {
    const el = document.activeElement;
    if (!el || el === document.body) return fn();
    const anc = el.id ? null : el.closest('[id]'), sel = el.dataset?.k !== undefined ? `[data-k="${CSS.escape(el.dataset.k)}"]` : el.tagName.toLowerCase();
    const n = anc ? [...anc.querySelectorAll(sel)].indexOf(el) : -1, id = el.id, ancId = anc?.id;
    fn();
    if (el.isConnected) return;
    const next = id ? document.getElementById(id) : n >= 0 ? document.getElementById(ancId)?.querySelectorAll(sel)[n] : null;
    next?.focus({preventScroll: true});
}

// Roving tabindex de uma grade de teclas: só uma é tab-stop (a primeira selecionada, senão a primeira) e as setas
// andam pela vizinha mais próxima naquela direção. Um Tab cruza o teclado inteiro em vez de ~90 paradas.
export function roveKeys(root, selector, isSel = (el) => el.getAttribute('aria-pressed') === 'true') {
    const els = [...root.querySelectorAll(selector)];
    const stop = els.find(isSel) ?? els[0];
    els.forEach((e) => { e.tabIndex = e === stop ? 0 : -1; });
    root.onkeydown = (e) => {
        const dir = {ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1]}[e.key];
        const from = e.target.matches?.(selector) ? e.target : null;
        if (!dir || !from || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
        const a = from.getBoundingClientRect(), ax = a.left + a.width / 2, ay = a.top + a.height / 2;
        let best = null, bd = Infinity;
        for (const o of els) {
            if (o === from) continue;
            const r = o.getBoundingClientRect(), dx = r.left + r.width / 2 - ax, dy = r.top + r.height / 2 - ay;
            const along = dx * dir[0] + dy * dir[1], across = Math.abs(dx * dir[1]) + Math.abs(dy * dir[0]);
            if (along <= 1) continue;
            const d = along + across * 3;
            if (d < bd) { bd = d; best = o; }
        }
        if (!best) return;
        e.preventDefault();
        els.forEach((x) => { x.tabIndex = x === best ? 0 : -1; });
        best.focus();
    };
}

export function toast(text, ms = 3000) {
    const e = $('toast');
    e.textContent = text;
    if (/^(Não|Falha|Erro)/i.test(text)) ms = Math.max(ms, 4500);
    e.classList.remove('translate-y-20');
    clearTimeout(e._t);
    e._t = setTimeout(() => { e.classList.add('translate-y-20'); e._t = setTimeout(() => { e.textContent = ''; }, 300); }, ms);
}
