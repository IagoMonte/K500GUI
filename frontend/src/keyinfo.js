// Popover da tecla selecionada e a atribuição de ações.
import {$, BTN_SM, toast} from './ui.js';
import {app, P, keyEl, name, info, actionName, effective} from './store.js';
import {setKeyAction, resetKey, bindMacro, isModified, escapeHtml as esc} from './model.js';
import {render} from './render.js';

// Atribui uma ação às teclas editáveis; avisa nas que afetam o teclado todo (FN, RESET).
export function assignAction(ids, actionId) {
    const a = app.actionById[actionId];
    const done = ids.filter((id) => setKeyAction(P(), id, actionId, info(id)));
    if (!done.length) { toast('Esta tecla não tem célula no KEY_MAP deste formato: não dá para alterar'); return; }
    render();
    if (a && a.warn) toast(`⚠ ${a.name} afeta o teclado todo`, 3500);
}

export function renderKeyInfo() {
    const el = $('keyInfo');
    app.sel = app.sel.filter((id) => keyEl(id));
    const {sel, state, actionsOpen} = app;
    if (!sel.length || app.dragging) { el.style.display = 'none'; return; }
    const l = P().led, one = sel.length === 1, id = sel[0];
    const own = sel.filter((k) => l.keys[k]);
    const dot = (c) => `<span class="inline-block size-3.5 rounded-full border border-line" style="background:${c}"></span>`;
    let html = `<span class="font-semibold">${one ? name(id) : sel.length + ' teclas'}</span>`;
    html += `<div class="flex items-center gap-2">${own.length ? dot(l.keys[own[0]]) + (one ? 'Cor própria' : own.length + ' com cor própria') : dot(l.color) + 'Cor global'}
        ${own.length ? `<button class="${BTN_SM}" id="clearColor">Usar cor global</button>` : ''}</div>`;
    if (one) {
        const ki = info(id), ov = P().keyMap[id] !== undefined, mod = isModified(P(), id, ki), eff = effective(id);
        const cls = 'w-full rounded-md border border-line bg-input px-2 py-[5px] text-[13px] text-ink';
        const bound = P().binds[id];
        const macros = state.macros.length ? `<optgroup label="Macros">${state.macros.map((m, i) => `<option value="m${i}"${bound === i ? ' selected' : ''}${m.steps.length ? '' : ' disabled'}>Macro: ${esc(m.name)}${m.steps.length ? '' : ' (vazia)'}</option>`).join('')}</optgroup>` : '';
        if (!ki.editable) html += `<select id="bindSel" aria-label="Função da tecla" disabled class="${cls}"><option>Sem célula (não editável)</option></select>`;
        else html += `<select id="bindSel" aria-label="Função da tecla" class="${cls}">
            ${bound !== undefined ? `<option value="">Restaurar padrão (${actionName(ki.base)})</option>`
                : ov ? `<option value="__cur" selected>Alterada: ${actionName(eff)}</option><option value="">Restaurar padrão (${actionName(ki.base)})</option>`
                : `<option value="">${mod ? 'Padrão: ' + actionName(eff) : 'Padrão (' + name(id) + ')'}</option>`}
            ${macros}
        </select>`;
    }
    el.innerHTML = html;
    el.style.display = 'flex';
    const k = keyEl(sel[sel.length - 1]).getBoundingClientRect();
    const w = el.offsetWidth, x = Math.max(8, Math.min(innerWidth - w - 8, k.left + k.width / 2 - w / 2));
    // com o painel de ações aberto (fica abaixo do teclado) o popover sobe para não cobri-lo
    el.classList.toggle('before:hidden', actionsOpen);
    el.style.left = x + 'px'; el.style.top = (actionsOpen ? Math.max(8, k.top - el.offsetHeight - 10) : k.bottom + 10) + 'px';
    el.style.setProperty('--ax', (k.left + k.width / 2 - x - 5) + 'px');
    if (one) $('bindSel').onchange = (e) => {
        const v = e.target.value;
        if (v === '') { resetKey(P(), id); render(); } else if (/^m\d+$/.test(v)) { bindMacro(P(), id, +v.slice(1)); render(); }
    };
    if (own.length) $('clearColor').onclick = () => { app.sel.forEach((k) => delete l.keys[k]); render(); };
}
