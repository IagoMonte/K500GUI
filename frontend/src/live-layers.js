// Painel de layers do editor (como o de um editor de vídeo): a pilha da de cima para a de baixo, com olho (ocultar), solo (só no
// preview), blend, opacidade, duplicar, excluir, renomear e reordenar arrastando. Cada layer lembra a seleção de teclas (live-editor.js).
// A lógica das operações é de framedit.js; aqui só há tela. As linhas são reaproveitadas enquanto a pilha não muda: recriar o
// slider de opacidade no meio do arrasto o soltaria.
import {$, toast} from './ui.js';
import {app} from './store.js';
import {addLayer, duplicateLayer, deleteLayer, moveLayer, renameLayer, setLayerProp} from './framedit.js';
import {paintLive} from './live-preview.js';

let edLayerDo = () => {}, selectLayer = () => {}, drag = null, swallowClick = false, sig = '';
const rows = () => [...$('edLayerList').children];
const BTN = 'cursor-pointer rounded border border-line bg-panel px-1.5 py-px text-[12px] text-ink disabled:cursor-default disabled:opacity-40';
const idxOf = (row) => +row.dataset.i;   // índice na lista do arquivo (a linha de cima da tela é a ÚLTIMA da lista)

function makeRow() {
    const r = document.createElement('div');
    r.setAttribute('role', 'listitem'); r.tabIndex = 0;
    r.className = 'flex h-8 shrink-0 items-center gap-1.5 border-b border-line px-1.5 text-[12px] outline-offset-[-2px]';
    r.innerHTML = `<span data-grip class="w-3 cursor-grab select-none text-center text-muted" title="Arraste para reordenar">⠿</span>
        <button data-eye class="${BTN} w-6 !py-0.5" title="Mostrar/ocultar a layer (some da animação, do envio e do preview)"></button>
        <button data-solo class="${BTN} w-6 !py-0.5" title="Solo: mostra só esta layer no preview (não muda o arquivo nem o envio ao teclado)">S</button>
        <span data-kind class="w-3 text-center text-muted" aria-hidden="true"></span>
        <span data-name class="min-w-0 flex-1 cursor-pointer truncate" title="Duplo clique ou F2 renomeia"></span>
        <button data-dup class="${BTN}" title="Duplicar (a cópia fica logo acima)" aria-label="Duplicar layer">⧉</button>
        <button data-del class="${BTN}" title="Excluir a layer (Ctrl+Z desfaz)" aria-label="Excluir layer">✕</button>`;
    return r;
}

export function renderLayers() {
    const {live, ed} = app, layers = live.mode?.layers ?? [], list = $('edLayerList');
    if (live.solo && !layers.some((l) => l.name === live.solo)) live.solo = '';   // a layer em solo sumiu
    const now = layers.map((l) => l.name + '\u0000' + l.type).join('\u0001');
    if (now !== sig || list.children.length !== layers.length) {   // pilha mudou: refaz as linhas (a de cima da tela = a última do arquivo)
        if (list.contains(document.activeElement) && document.activeElement.matches('input[data-edit]')) return;
        list.textContent = '';
        for (let d = 0; d < layers.length; d++) list.append(makeRow());
        sig = now;
    }
    rows().forEach((r, d) => {
        const i = layers.length - 1 - d, L = layers[i];
        r.dataset.i = i;
        const cur = i === ed.layer;
        r.classList.toggle('bg-accent-soft', cur);
        r.setAttribute('aria-current', String(cur));
        const eye = r.querySelector('[data-eye]'), hidden = L.hidden === true;
        eye.textContent = hidden ? '○' : '◉'; eye.setAttribute('aria-pressed', String(!hidden)); eye.setAttribute('aria-label', hidden ? `Mostrar ${L.name}` : `Ocultar ${L.name}`);
        const solo = r.querySelector('[data-solo]');
        const on = live.solo === L.name;   // as classes de cor do botão trocam por inteiro (duas de fundo juntas brigam)
        solo.classList.toggle('bg-accent', on); solo.classList.toggle('text-on-accent', on); solo.classList.toggle('bg-panel', !on); solo.classList.toggle('text-ink', !on);
        solo.setAttribute('aria-pressed', String(live.solo === L.name)); solo.setAttribute('aria-label', `Solo em ${L.name}`);
        r.querySelector('[data-kind]').textContent = L.type === 'formula' ? 'ƒ' : '▦';
        r.querySelector('[data-kind]').title = L.type === 'formula' ? 'Layer de fórmula (o código se edita no texto)' : 'Layer de quadros';
        const nm = r.querySelector('[data-name]');
        if (nm.textContent !== L.name) nm.textContent = L.name;
        nm.classList.toggle('text-muted', hidden); nm.classList.toggle('line-through', hidden);
        r.querySelector('[data-del]').disabled = layers.length <= 1;
    });
    $('edLayerSolo').textContent = live.solo ? `· solo: ${live.solo}` : '';
}

// Renomeia a layer i. A memória da layer (seleção, quadro), o solo e a escolha acompanham o nome novo ANTES de gravar: o editor acha a
// layer pelo nome. Devolve false (com aviso) se o nome for vazio, repetido ou comprido demais.
export function commitRename(i, name) {
    const {ed, live} = app, L = live.mode.layers[i], n = name.trim();
    if (n === L.name) return true;
    try { renameLayer(live.mode, i, n); } catch (e) { toast(e.message, 4500); return false; }
    const mem = ed.perLayer.get(L.name);
    if (mem) ed.perLayer.set(n, mem);
    if (ed.layerName === L.name) ed.layerName = n;
    if (live.solo === L.name) live.solo = n;
    edLayerDo((m) => renameLayer(m, i, n), 'rename');
    return true;
}

function rename(row) {
    const L = app.live.mode.layers[idxOf(row)], nm = row.querySelector('[data-name]');
    const input = Object.assign(document.createElement('input'), {value: L.name, maxLength: 40});
    input.dataset.edit = '1';
    input.className = 'min-w-0 flex-1 rounded border border-line bg-input px-1 py-px text-[12px] text-ink';
    nm.replaceWith(input); input.focus(); input.select();
    let done = false;
    const finish = (commit) => {
        if (done) return; done = true;
        delete input.dataset.edit;   // acabou a edição: o painel pode refazer a linha
        if (commit) commitRename(idxOf(row), input.value);
        sig = ''; renderLayers();
    };
    input.onkeydown = (e) => { if (e.key === 'Enter') finish(true); else if (e.key === 'Escape') { e.stopPropagation(); finish(false); } };
    input.onblur = () => finish(true);
}

// ---- arrastar para reordenar (ponteiro no document: o botão da linha é recriado a cada edição) ----
const nearestRow = (y) => {
    let best = 0, dist = Infinity;
    rows().forEach((r, d) => { const b = r.getBoundingClientRect(), k = Math.abs(y - (b.top + b.height / 2)); if (k < dist) { dist = k; best = d; } });
    return best;
};
function markDrop(toDisplay) {
    rows().forEach((r, d) => {
        const on = drag?.active && d === toDisplay && d !== drag.fromDisplay;
        r.classList.toggle('outline-2', on); r.classList.toggle('outline-accent', on);
        r.classList.toggle('opacity-50', !!drag?.active && d === drag.fromDisplay);
    });
}
function dragMove(e) {
    if (!drag) return;
    if (!drag.active) { if (Math.abs(e.clientY - drag.y0) < 6) return; drag.active = true; }
    drag.toDisplay = nearestRow(e.clientY);
    markDrop(drag.toDisplay);
}
function dragEnd() {
    if (!drag) return;
    const {fromDisplay, toDisplay, active} = drag, n = rows().length;
    drag = null;
    if (!active) return;
    swallowClick = true; setTimeout(() => { swallowClick = false; }, 0);
    markDrop(-1);
    if (toDisplay !== fromDisplay) edLayerDo((m) => moveLayer(m, n - 1 - fromDisplay, n - 1 - toDisplay), 'movelayer');
}

export function bindLayers(applyLayerEdit, pickLayer) {
    edLayerDo = applyLayerEdit; selectLayer = pickLayer;
    const list = $('edLayerList');
    $('edLayerNew').onclick = () => edLayerDo((m) => addLayer(m), 'newlayer');
    list.addEventListener('click', (e) => {
        if (swallowClick) return;
        const row = e.target.closest('[role=listitem]');
        if (!row) return;
        const i = idxOf(row), L = app.live.mode.layers[i];
        if (e.target.closest('[data-eye]')) edLayerDo((m) => setLayerProp(m, i, 'hidden', !L.hidden), 'hide');
        else if (e.target.closest('[data-solo]')) { app.live.solo = app.live.solo === L.name ? '' : L.name; app.live.rev++; paintLive(); renderLayers(); }
        else if (e.target.closest('[data-dup]')) edLayerDo((m) => duplicateLayer(m, i), 'dup');
        else if (e.target.closest('[data-del]')) edLayerDo((m) => ({mode: deleteLayer(m, i)}), 'dellayer');
        else if (!e.target.closest('input,select')) selectLayer(i);
    });
    list.addEventListener('dblclick', (e) => { const row = e.target.closest('[role=listitem]'); if (row && e.target.closest('[data-name]')) rename(row); });
    list.addEventListener('pointerdown', (e) => {
        const row = e.target.closest('[role=listitem]');
        if (!row || !e.target.closest('[data-grip]') || e.button > 0) return;
        e.preventDefault();
        const d = rows().indexOf(row);
        drag = {fromDisplay: d, toDisplay: d, y0: e.clientY, active: false};
    });
    list.addEventListener('keydown', (e) => {
        const row = e.target.closest('[role=listitem]');
        if (row && e.target === row && !e.altKey && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); selectLayer(idxOf(row)); return; }
        if (row && e.target === row && e.key === 'F2') { e.preventDefault(); rename(row); return; }
        if (!row || e.target !== row || !e.altKey || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown')) return;
        e.preventDefault();
        const from = idxOf(row), to = from + (e.key === 'ArrowUp' ? 1 : -1);   // para cima na tela = índice maior
        if (to < 0 || to >= rows().length) return;
        edLayerDo((m) => moveLayer(m, from, to), 'movelayer');
        requestAnimationFrame(() => rows().find((r) => idxOf(r) === to)?.focus());
    });
    document.addEventListener('pointermove', dragMove);
    document.addEventListener('pointerup', dragEnd);
    document.addEventListener('pointercancel', dragEnd);
}
