import {SaveProfile, CheckMacro} from '../wailsjs/go/main/App';
import {$, BTN_SM, toast, keepFocus} from './ui.js';
import {app, P, blocked, once} from './store.js';
import {clone, deleteMacro, macroUsage, nextMacroName, MacroRecorder, MAX_MACROS, escapeHtml as esc} from './model.js';
import {ask, modalIsOpen} from './modal.js';
import {render} from './render.js';

// Macros são globais: excluir mexe nos vínculos de todos os perfis. Os perfis são regravados primeiro; se
// um falhar, nada muda (a lista de macros e os vínculos em disco não podem ficar desencontrados).
export async function removeMacro(i) {
    if (blocked()) return;
    const {state, saved} = app;
    const next = clone(saved);
    deleteMacro(next, i);
    const changed = next.profiles.map((_, j) => j).filter((j) => JSON.stringify(next.profiles[j].binds) !== JSON.stringify(saved.profiles[j].binds));
    const written = [];
    for (const j of changed) {
        try { await SaveProfile(state.size, next.profiles[j], next.macros, false); written.push(j); } catch (e) {
            for (const w of written) await SaveProfile(state.size, saved.profiles[w], saved.macros, false).catch(() => {});
            toast(`Macro não excluída: não salvou ${next.profiles[j].name}: ${e}`, 6000);
            return;
        }
    }
    deleteMacro(state, i); saved.macros = next.macros; saved.profiles = next.profiles;
    app.selMacro = Math.max(0, app.selMacro - 1); render();
}

// Grava a macro editada. Como em removeMacro, os perfis salvos que a usam são regravados primeiro (o MACROS.hex
// de cada pasta acompanha); se um falhar, nada muda.
async function commitMacro(i, m) {
    const {state, saved} = app;
    const next = clone(saved.macros);
    next[i] = clone(m);
    const using = saved.profiles.map((_, j) => j).filter((j) => Object.values(saved.profiles[j].binds).includes(i));
    const written = [];
    for (const j of using) {
        try { await SaveProfile(state.size, saved.profiles[j], next, false); written.push(j); } catch (e) {
            for (const w of written) await SaveProfile(state.size, saved.profiles[w], saved.macros, false).catch(() => {});
            toast(`Macro não salva: não salvou ${saved.profiles[j].name}: ${e}`, 6000);
            return false;
        }
    }
    state.macros[i] = clone(m); saved.macros[i] = clone(m);
    return true;
}

// ---- editor (visual.md §4 › Editor de macro) ----
const ed = {i: -1, draft: null, orig: '', rec: null, seq: 0, ok: false};
// Escape não está em BrowserCodes (cancela a seleção no remap), mas numa macro é uma tecla como as outras.
const codeAction = (code) => app.codes[code] ?? (code === 'Escape' ? 'key.Esc' : undefined);
const MOUSE = {0: 'mouse.left', 1: 'mouse.middle', 2: 'mouse.right'};
const BTN = 'cursor-pointer rounded border border-line bg-panel px-1.5 text-[11px] text-ink';

function stepRows() {
    const {draft} = ed;
    if (!draft.steps.length) return `<div class="p-2 text-muted">${ed.rec ? 'Gravando: aperte teclas ou clique aqui com o mouse…' : 'Sem passos'}</div>`;
    return draft.steps.map((s, i) => `<div class="flex items-center gap-2 px-1.5 py-0.5" data-i="${i}">
        <span class="w-6 text-right text-muted">${i + 1}.</span><span class="min-w-0 grow truncate">${esc(app.actionById[s.key]?.name ?? s.key)} ${s.up ? '↑' : '↓'}</span>
        <input type="number" min="0" max="45000" value="${s.wait || 0}" data-wait aria-label="Espera em ms" class="w-[72px] rounded border border-line bg-panel px-1 py-px text-right text-ink"${ed.rec ? ' disabled' : ''}/>
        <span class="text-muted">ms</span><button data-del class="${BTN}" aria-label="Excluir passo"${ed.rec ? ' disabled' : ''}>✕</button></div>`).join('');
}

async function check() {
    const seq = ++ed.seq, m = {...ed.draft, name: ed.draft.name.trim() || ' '};
    const c = await CheckMacro(m);
    if (seq !== ed.seq) return;   // chegou depois de uma edição mais nova
    const nameBad = !ed.draft.name.trim();
    const err = nameBad ? 'Dê um nome à macro.' : c.error;
    ed.ok = !err && !ed.rec;
    $('mmInfo').innerHTML = `<span class="${c.bytes > c.max ? 'text-danger' : ''}">${c.bytes} de ${c.max} bytes</span>`;
    $('mmError').textContent = err; $('mmError').classList.toggle('hidden', !err);
    $('mmSave').disabled = !ed.ok;
}

function paint(keepScroll = false) {
    const box = $('mmSteps'), top = box.scrollTop;
    keepFocus(() => { box.innerHTML = stepRows(); });
    box.scrollTop = keepScroll ? top : box.scrollHeight;
    const rec = !!ed.rec;
    $('mmRec').textContent = rec ? '■ Parar' : '● Gravar';
    $('mmHint').textContent = rec ? '· gravando' : '';
    for (const id of ['mmKey', 'mmWait', 'mmTap', 'mmDown', 'mmUp', 'mmClear', 'mmName', 'mmCycles']) $(id).disabled = rec;
    check();
}

function stopRec(why = '') {
    if (!ed.rec) return;
    const r = ed.rec;
    removeEventListener('keydown', r.kd, true); removeEventListener('keyup', r.ku, true); removeEventListener('blur', r.blur);
    $('mmSteps').removeEventListener('mousedown', r.md); $('mmSteps').removeEventListener('mouseup', r.mu); $('mmSteps').removeEventListener('contextmenu', r.cm);
    ed.draft.steps = r.rec.finish();
    ed.rec = null;
    paint();
    if (why) toast(why, 3500);
}

// confirm=false: veio do botão Gravar do painel, onde o editor é um rascunho que o Cancelar descarta.
async function startRec(confirm = true) {
    if (ed.rec) return;
    if (confirm && ed.draft.steps.length && (await ask('Gravar por cima?', 'Os passos atuais desta macro serão substituídos pela gravação.', ['Gravar por cima', 'Cancelar'])) !== 'Gravar por cima') { keepInert(); return; }
    keepInert();
    const rec = new MacroRecorder(), keys = new Set(app.macroKeys.map((a) => a.id));
    const add = (id, up, t) => {
        if (!id || !keys.has(id)) return toast(`${id ? app.actionById[id]?.name ?? id : 'Essa tecla'} não pode entrar em macro`, 2500);
        if (!rec.event(id, up, t)) return;
        ed.draft.steps = rec.steps; paint();
    };
    const key = (up) => (e) => {
        e.preventDefault(); e.stopImmediatePropagation();   // nada do app (nem o Esc) enxerga a tecla gravada
        if (!e.repeat) add(codeAction(e.code), up, e.timeStamp);
    };
    const mouse = (up) => (e) => { e.preventDefault(); add(MOUSE[e.button], up, e.timeStamp); };
    const r = {rec, kd: key(false), ku: key(true), md: mouse(false), mu: mouse(true), cm: (e) => e.preventDefault(), blur: () => stopRec('Gravação parada: a janela perdeu o foco')};
    ed.rec = r;
    ed.draft.steps = [];
    addEventListener('keydown', r.kd, true); addEventListener('keyup', r.ku, true); addEventListener('blur', r.blur);
    $('mmSteps').addEventListener('mousedown', r.md); $('mmSteps').addEventListener('mouseup', r.mu); $('mmSteps').addEventListener('contextmenu', r.cm);
    $('mmSteps').focus();
    paint();
}

// O modal de perguntas (ask) devolve o app ao foco ao fechar; com o editor aberto ele continua inerte.
const keepInert = () => { if (app.macroEditing) document.body.firstElementChild.inert = true; };

function closeEditor() {
    stopRec();
    $('macroModal').classList.replace('flex', 'hidden');
    document.body.firstElementChild.inert = false;
    app.macroEditing = false;
    document.removeEventListener('keydown', onEditorKey);
    ed.i = -1;
}

async function cancelEditor() {
    if (ed.rec) return;
    if (JSON.stringify(ed.draft) !== ed.orig && (await ask('Descartar alterações?', 'A macro volta ao que estava salvo.', ['Descartar', 'Continuar editando'])) !== 'Descartar') { keepInert(); return; }
    const gone = ed.fresh && ed.draft.steps.length === 0 ? ed.i : -1;   // macro recém-criada e abandonada vazia: não deixa lixo
    closeEditor();
    if (gone >= 0 && app.state.macros[gone]?.steps.length === 0) {
        app.state.macros.splice(gone, 1); app.saved.macros.splice(gone, 1);
        app.selMacro = Math.max(0, Math.min(app.selMacro, app.state.macros.length - 1)); render();
    }
}
const onEditorKey = (e) => { if (e.key === 'Escape' && !modalIsOpen()) cancelEditor(); };

async function saveEditor() {
    if (!ed.ok || blocked()) return;
    const m = {...ed.draft, name: ed.draft.name.trim()};
    const i = ed.i, used = app.state.profiles.some((p) => macroUsage(p, i));
    $('mmSave').disabled = true;
    if (!(await commitMacro(i, m))) { $('mmSave').disabled = false; return; }
    closeEditor();
    render();
    toast(used ? 'Macro salva. Aplique o perfil para enviá-la ao teclado' : 'Macro salva', 3500);
}

function openEditor(i, record, fresh = false) {
    ed.fresh = fresh; ed.i = i; ed.draft = clone(app.state.macros[i]); ed.orig = JSON.stringify(ed.draft); ed.rec = null;
    $('mmName').value = ed.draft.name; $('mmCycles').value = ed.draft.cycles;
    const sel = $('mmKey');
    sel.textContent = '';
    for (const cat of [...new Set(app.macroKeys.map((a) => a.category))]) {
        const g = document.createElement('optgroup'); g.label = cat;
        for (const a of app.macroKeys.filter((x) => x.category === cat)) g.append(new Option(a.name, a.id));
        sel.append(g);
    }
    app.macroEditing = true;
    document.body.firstElementChild.inert = true;
    $('macroModal').classList.replace('hidden', 'flex');
    document.addEventListener('keydown', onEditorKey);
    paint();
    if (record) startRec(false); else { $('mmName').focus(); $('mmName').select(); }
}

function bindEditor() {
    const push = (...steps) => { ed.draft.steps.push(...steps); paint(); };
    const wait = () => Math.max(0, Math.min(45000, Math.round(+$('mmWait').value) || 0));
    $('mmDown').onclick = () => push({key: $('mmKey').value, wait: wait()});
    $('mmUp').onclick = () => push({key: $('mmKey').value, up: true, wait: wait()});
    $('mmTap').onclick = () => push({key: $('mmKey').value, wait: 30}, {key: $('mmKey').value, up: true, wait: wait()});
    $('mmClear').onclick = () => { ed.draft.steps = []; paint(); };
    $('mmRec').onclick = () => (ed.rec ? stopRec() : startRec());
    $('mmName').oninput = () => { ed.draft.name = $('mmName').value; check(); };
    $('mmCycles').oninput = () => { ed.draft.cycles = Math.round(+$('mmCycles').value) || 0; check(); };
    $('mmSteps').onclick = (e) => {
        if (ed.rec) return;
        const row = e.target.closest('[data-i]');
        if (row && e.target.closest('[data-del]')) { ed.draft.steps.splice(+row.dataset.i, 1); paint(true); }
    };
    $('mmSteps').onchange = (e) => {
        const row = e.target.closest('[data-i]');
        if (!row || !e.target.matches('[data-wait]')) return;
        ed.draft.steps[+row.dataset.i].wait = Math.max(0, Math.min(45000, Math.round(+e.target.value) || 0));
        paint(true);
    };
    $('mmSave').onclick = () => saveEditor();
    $('mmCancel').onclick = () => cancelEditor();
    $('macroModal').onclick = (e) => { if (e.target === $('macroModal')) cancelEditor(); };
}

export function renderMacros() {
    const {state, selMacro} = app;
    const l = $('macroList');
    l.innerHTML = '';
    state.macros.forEach((m, i) => {
        const li = document.createElement('li');
        li.className = 'macro flex cursor-pointer items-center justify-between gap-2 rounded-md px-2.5 py-2 ' +
            (i === selMacro ? 'bg-accent-soft text-accent' : 'hover:bg-input');
        const used = macroUsage(P(), i);
        li.innerHTML = `<span class="min-w-0 truncate">${esc(m.name)}</span><small class="text-[12px] text-muted"${used ? ` title="Vinculada a ${used} tecla(s) neste perfil"` : ''}>${m.steps.length} passos</small>`;
        li.tabIndex = 0; li.setAttribute('role', 'button'); li.setAttribute('aria-pressed', String(i === selMacro));
        li.onclick = () => { app.selMacro = i; render(); };
        li.onkeydown = (e) => {
            if (e.key !== 'Enter' && e.key !== ' ') return;
            e.preventDefault(); app.selMacro = i; render();
            $('macroList').children[i]?.focus();
        };
        l.appendChild(li);
    });
    const m = state.macros[selMacro];
    $('macroDetail').innerHTML = m ? `
        <div class="break-all font-semibold">${esc(m.name)}</div>
        <div class="mt-1 mb-2.5 text-[12px] text-muted">${m.steps.length ? m.steps.length + ' passos' : 'Sem passos'}${m.cycles > 1 ? ' · repete ' + m.cycles + '×' : ''}</div>
        <div class="flex flex-wrap gap-1.5">
            <button class="${BTN_SM}" data-act="rec">● Gravar</button>
            <button class="${BTN_SM}" data-act="edit">Editar</button>
            <button class="${BTN_SM}" data-act="del">Excluir</button>
            ${macroUsage(P(), selMacro) ? `<button class="${BTN_SM}" data-act="unbind">Desvincular deste perfil</button>` : ''}
        </div>` : '<span class="text-muted">Nenhuma macro</span>';
    const act = (a) => $('macroDetail').querySelector(`[data-act=${a}]`);
    if (m) {
        act('rec').onclick = () => openEditor(app.selMacro, true);
        act('edit').onclick = () => openEditor(app.selMacro, false);
        act('del').onclick = () => once(removeMacro)(app.selMacro);
        const unbind = act('unbind');
        if (unbind) unbind.onclick = () => {
            for (const [k, v] of Object.entries(P().binds)) if (v === app.selMacro) delete P().binds[k];
            render();
        };
    }
}

export function bindMacros() {
    bindEditor();
    $('newMacro').onclick = () => {
        if (app.state.macros.length >= MAX_MACROS) { toast(`O teclado guarda só ${MAX_MACROS} macros: exclua uma para criar outra`, 4000); return; }
        const m = {name: nextMacroName(app.state.macros), cycles: 1, steps: []};
        app.state.macros.push(m); app.saved.macros.push(clone(m));
        app.selMacro = app.state.macros.length - 1; render();
        openEditor(app.selMacro, false, true);   // criar já leva à edição: o usuário não precisa achar o "Editar"
    };
}
