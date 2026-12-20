// Painel de ações: lista para arrastar até a tecla (ou clicar com teclas selecionadas).
import {$, BTN_SM, toast} from './ui.js';
import {app} from './store.js';
import {assignAction} from './keyinfo.js';

let actionQuery = '', actionCat = '';

export function renderActionsPanel() {
    const el = $('actionsPanel');
    $('actionsToggle').className = BTN_SM + (app.actionsOpen ? ' !border-accent !text-accent' : '');
    $('actionsToggle').setAttribute('aria-expanded', String(app.actionsOpen));
    el.style.display = app.actionsOpen ? 'flex' : 'none';
    if (!app.actionsOpen) return;
    const cats = [...new Set(app.actionList.map((a) => a.category))];
    const q = actionQuery.trim().toLowerCase();
    const shown = app.actionList.filter((a) => (!actionCat || a.category === actionCat) && (!q || (a.name + ' ' + a.id).toLowerCase().includes(q)));
    el.innerHTML = `
        <div class="flex flex-wrap items-center gap-2">
            <input id="actQ" aria-label="Buscar ação" placeholder="Buscar ação…" value="${actionQuery.replace(/"/g, '&quot;')}" class="w-[180px] rounded-md border border-line bg-input px-2 py-[5px] text-[13px] text-ink">
            <select id="actCat" aria-label="Categoria" class="rounded-md border border-line bg-input px-2 py-[5px] text-[13px] text-ink">
                <option value="">Todas as categorias</option>${cats.map((c) => `<option ${c === actionCat ? 'selected' : ''}>${c}</option>`).join('')}
            </select>
            <span class="text-[12px] text-muted">${shown.length} ações</span>
        </div>
        <div id="actList" class="flex max-h-[168px] flex-wrap gap-1.5 overflow-auto"></div>`;
    const list = $('actList');
    shown.forEach((a) => {
        const b = document.createElement('button');
        b.draggable = true;
        b.dataset.act = a.id;
        b.title = `${a.category} · ${a.id}`;
        b.className = BTN_SM + (a.warn ? ' !border-[#ff9500]' : '');
        b.textContent = (a.warn ? '⚠ ' : '') + a.name;
        b.ondragstart = (e) => { e.dataTransfer.setData('text/plain', a.id); e.dataTransfer.effectAllowed = 'copy'; };
        b.onclick = () => {
            if (!app.sel.length) { toast('Selecione uma tecla primeiro, ou arraste a ação até ela'); return; }
            assignAction(app.sel, a.id);
        };
        list.appendChild(b);
    });
    $('actQ').oninput = (e) => { actionQuery = e.target.value; renderActionsPanel(); $('actQ').focus(); $('actQ').setSelectionRange(actionQuery.length, actionQuery.length); };
    $('actCat').onchange = (e) => { actionCat = e.target.value; renderActionsPanel(); };
}

export function bindActionsPanel() {
    $('actionsToggle').onclick = () => { app.actionsOpen = !app.actionsOpen; renderActionsPanel(); };
}
