// Teclado virtual da aba de perfil: desenho, seleção por clique/arraste e soltar ações nas teclas.
import {$, KEY, roveKeys} from './ui.js';
import {isCompact} from './compact.js';
import {app, P, keyEls, keyEl, info, effective, actionName} from './store.js';
import {keyGlow, toggleKey, isModified, shortLabel} from './model.js';
import {anim, addPress} from './anim.js';
import {assignAction} from './keyinfo.js';
import {render} from './render.js';

let dragMoved = false;   // app.dragging: false | true | 'toggle'

export function addSel(id) { if (!app.sel.includes(id)) { app.sel.push(id); keyEl(id).classList.add('sel', 'outline-2', 'outline-offset-1', 'outline-white'); } }

function renderBlock(rows) {
    const blk = document.createElement('div');
    blk.className = 'flex flex-col gap-1';
    rows.forEach((r) => {
        const row = document.createElement('div');
        if (r.gap) { row.className = 'h-2.5'; blk.appendChild(row); return; }
        row.className = 'flex h-[38px] gap-1';
        r.keys.forEach((k) => {
            const d = document.createElement('div');
            d.className = KEY + (k.blank ? ' blank invisible' : ' key');
            d.style.setProperty('--w', k.w);
            if (!k.blank) {
                const id = k.id;
                app.labels[id] = k.label;
                d.className = 'key ' + KEY;
                const ki = info(id), mod = isModified(P(), id, ki);
                d.textContent = mod ? shortLabel(app.actionById[effective(id)] || {id: '', name: '?'}) : k.label;
                d.dataset.k = id;
                d.setAttribute('role', 'button');
                d.setAttribute('aria-label', mod ? `${k.label}, modificada: faz ${actionName(effective(id))}` : k.label);
                d.setAttribute('aria-pressed', app.sel.includes(id) ? 'true' : 'false');
                d.onkeydown = (e) => {
                    if (e.key !== 'Enter' && e.key !== ' ') return;
                    e.preventDefault();
                    app.sel = (e.ctrlKey || e.metaKey || e.shiftKey) ? toggleKey(app.sel, id) : [id];
                    render();
                    keyEl(id)?.focus();
                };
                if (mod) {
                    d.dataset.mod = '1';
                    const dot = document.createElement('i');
                    dot.className = 'absolute bottom-[3px] left-[3px] size-[5px] rounded-full bg-accent';
                    d.appendChild(dot);
                    d.title = `Modificada: faz ${actionName(effective(id))} (natural: ${k.label})`;
                }
                if (!ki.editable) { d.dataset.fixed = '1'; d.title = 'Sem célula no KEY_MAP deste formato: não editável'; d.className += ' opacity-70'; }
                d.ondragover = (e) => { if (ki.editable) e.preventDefault(); };
                d.ondrop = (e) => { e.preventDefault(); const aid = e.dataTransfer.getData('text/plain'); if (app.actionById[aid]) assignAction(app.sel.includes(id) ? app.sel : [id], aid); };
                if (P().binds[id] !== undefined) d.className += " after:absolute after:right-[3px] after:bottom-[2px] after:text-[11px] after:font-bold after:text-accent after:content-['M']";
                if (P().led.keys[id]) d.className += " before:absolute before:top-1 before:right-1 before:size-[5px] before:rounded-full before:bg-(--glow) before:content-['']";
                if (app.sel.includes(id)) d.className += ' sel outline-2 outline-offset-1 outline-white';
                d.onmousedown = (e) => {
                    e.preventDefault();
                    document.activeElement?.blur();
                    if (anim.raf) addPress(id, performance.now() / 1000);
                    if (e.ctrlKey || e.metaKey || e.shiftKey) { app.sel = toggleKey(app.sel, id); render(); return; }
                    app.dragging = true; dragMoved = false;
                    if (app.sel.length === 1 && app.sel[0] === id) { app.dragging = 'toggle'; return; }
                    app.sel = [id]; render();
                };
                d.onmouseenter = () => { if (app.dragging) { dragMoved = true; if (app.dragging === 'toggle') app.dragging = true; addSel(id); } };
            }
            row.appendChild(d);
        });
        blk.appendChild(row);
    });
    return blk;
}

export function bindKeyDrag() {
    document.addEventListener('mouseup', () => {
        if (!app.dragging) return;
        if (app.dragging === 'toggle' && !dragMoved) app.sel = [];
        app.dragging = false; render();
    });
}

export function styleKeys() {
    keyEls().forEach((k, i) => {
        const c = keyGlow(P().led, k.dataset.k, i);
        k.style.setProperty('--glow', c);
        k.style.borderColor = c === 'transparent' ? '#000' : c;
    });
}

export function renderKb() {
    const kb = $('kb');
    kb.innerHTML = '';
    app.layouts[app.state.size].forEach((b) => kb.append(renderBlock(b)));
    const seg = $('sizeSeg');
    seg.innerHTML = '';
    app.sizes.forEach((s, i) => {
        const b = document.createElement('button');
        b.textContent = s;
        b.className = 'cursor-pointer px-3.5 py-1.5 text-[13px] ' + (i ? 'border-l border-line ' : '') +
            (s === app.state.size ? 'bg-accent font-semibold text-on-accent' : 'bg-transparent text-ink');
        b.onclick = () => { app.state.size = s; render(); };
        seg.appendChild(b);
    });
    styleKeys();
    roveKeys(kb, '.key[data-k]');
}

// Teclado escala até 2× para ocupar a largura, centralizado (visual.md §3).
export function fitKb() {
    const w = $('kbWrap'), kb = $('kb');
    kb.style.transform = 'none';
    let s = Math.min(2, w.clientWidth / kb.offsetWidth);
    // janela baixa: o teclado também tem que caber na altura, senão a aba rola só para ver a última fileira
    if (isCompact() && $('profileView').clientHeight) s = Math.min(s, Math.max(0.5, ($('profileView').clientHeight - (document.documentElement.dataset.ptab === 'luz' ? 40 : 90)) / kb.offsetHeight));
    kb.style.transform = `scale(${s})`;
    w.style.height = (kb.offsetHeight * s) + 'px';
}
