// Editor de quadros (sem código): edita a camada de quadros do MESMO .k5live; o texto continua sendo a fonte da verdade.
// Toda edição vira um modo novo (framedit.js), é regravada no campo de texto e recompilada. Desfazer/refazer guardam o texto.
import {$, toast, revealInStrip} from './ui.js';
import {app} from './store.js';
import {serializeLiveMode} from './livemode.js';
import {framesLayerIndex, ensureFramesLayer, setKeyColors, setKeyMap, clearKeys, layerSampler, addFrame, duplicateFrame, deleteFrame, setFrameTime, duplicateFrames, deleteFrames, fillFramesTo, fillDeficit, matchLayer, transitionFrames, TRANSITIONS, scaleHex, setLayerOption} from './framedit.js';
import {COLORS} from './model.js';
import {modalIsOpen, ask} from './modal.js';
import {applyLiveText, flushText, syncLive, paintLive} from './live-preview.js';
import {bindGradient, renderGradient} from './live-gradient.js';
import {bindReorder} from './live-reorder.js';
import {bindLayers, renderLayers} from './live-layers.js';
import {bindProps, renderProps} from './live-props.js';
import {bindTimeline, renderTimeline, revealTime} from './live-timeline.js';

const ED_SWATCHES = [...COLORS, '#000000'];
const appliedColor = () => scaleHex(app.ed.color, app.ed.bri / 100);
const curLayer = () => (app.live.mode && app.ed.layer >= 0 ? app.live.mode.layers[app.ed.layer] : null);
const edFrames = () => curLayer()?.frames ?? [];   // layer de fórmula não tem quadros

// ---- qual layer o editor está editando ----
// A escolha é guardada pelo NOME (o índice muda a cada reordenar/excluir/desfazer), e a seleção de teclas e o quadro aberto de cada
// layer ficam lembrados por nome: voltar para uma layer devolve a seleção que ela tinha. É só memória da tela (nada vai para o arquivo).
function enterLayer(i) {
    const {live, ed} = app, L = live.mode?.layers[i];
    ed.layer = i;
    if (!L) { ed.layerName = ''; return; }
    if (L.name === ed.layerName) return;   // a mesma layer (ex.: só mudou de posição na pilha): seleção e quadro seguem com ela
    ed.perLayer.set(ed.layerName, {sel: ed.sel, frame: ed.frame});
    const mem = ed.perLayer.get(L.name);
    ed.layerName = L.name;
    ed.sel = mem ? mem.sel.filter((id) => live.els.has(id)) : [];
    ed.frame = mem ? mem.frame : 0;
    ed.fsel = [ed.frame];
}
// Depois de qualquer mudança no texto: acha a layer escolhida pelo nome; se sumiu, cai na primeira de quadros (ou na de cima).
export function syncLayer() {
    const {live, ed} = app, layers = live.mode?.layers ?? [];
    let i = layers.findIndex((l) => l.name === ed.layerName);
    if (i < 0) { i = live.mode ? framesLayerIndex(live.mode) : -1; if (i < 0 && layers.length) i = layers.length - 1; }
    if (i >= 0 && layers[i].name !== ed.layerName) enterLayer(i); else ed.layer = i;
}
export function selectLayer(i) {
    enterLayer(i);
    ed_frameClamp();
    edSeek(); renderEditor();
}
const fillN = () => Math.max(1, Math.min(60, Math.round(+$('edFillN').value) || 1));
// O botão diz o que vai fazer: os que faltam para igualar a maior layer, ou N quando já é a maior.
function renderFillLabel() {
    const {live, ed} = app, falta = live.mode && ed.layer >= 0 ? fillDeficit(live.mode, ed.layer) : 0;
    $('edFillFrames').textContent = `Preencher +${falta > 0 ? falta : fillN()}`;
}
const range = (a, b) => Array.from({length: b - a + 1}, (_, k) => a + k);
const ed_frameClamp = () => { app.ed.frame = Math.max(0, Math.min(app.ed.frame, Math.max(0, edFrames().length - 1))); };

function edSeek() {                       // leva o cursor ao quadro atual e pausa (editar é parar para olhar o quadro)
    const fr = edFrames()[app.ed.frame];
    if (fr) app.live.t = fr.t;
    app.live.playing = false; syncLive(); paintLive();
}
function edCommit(next, kind, frame, pick, selected) {
    const {ed} = app;
    const text = serializeLiveMode(next), now = performance.now();
    // Só arrastar a cor/brilho/gradiente (as mesmas teclas no mesmo quadro) vira UMA edição; cada botão é uma.
    const merge = kind === 'paint' || kind === 'grad' ? `${kind}:${ed.frame}:${ed.sel.join()}` : kind === 'prop' || kind === 'time' ? `${kind}:${ed.layerName}` : '';
    if (!(merge && merge === ed.lastKind && now - ed.lastAt < 800)) ed.hist.push($('liveText').value);
    ed.lastKind = merge; ed.lastAt = now;
    $('liveText').value = text;
    applyLiveText(text);
    if (frame !== undefined) ed.frame = frame;
    if (pick !== undefined) enterLayer(pick);   // layer nova/escolhida pela operação
    syncLayer();
    ed_frameClamp();
    ed.fsel = selected && selected.length > 1 ? selected.filter((k) => k < edFrames().length) : [ed.frame];   // os quadros que a operação criou ficam selecionados: repetir de novo encadeia
    edSeek(); renderEditor();
}
// fn(modo, camada) devolve um modo ou {mode, index}. Cria a camada de quadros sozinho se o arquivo não tiver.
export function edDo(fn, kind) {
    const {live, ed} = app;
    flushText();
    if (!live.mode) { toast('Corrija o arquivo antes de editar pelo editor', 3500); return; }
    if (live.parseError) { toast('O texto tem erros: corrija ou desfaça antes de editar pelo editor', 4000); return; }
    try {
        let m = live.mode, l = ed.layer;
        if (m.layers[l] && m.layers[l].type !== 'frames' && framesLayerIndex(m) >= 0) { toast('Esta layer é de fórmula: o código se edita no texto. Escolha uma layer de quadros para pintar', 4500); return; }
        if (framesLayerIndex(m) < 0 || !m.layers[l]?.frames.length) { const r = ensureFramesLayer(m); m = r.mode; l = r.index; ed.frame = 0; ed.layerName = ''; }
        const out = fn(m, l);
        edCommit(out.mode || out, kind, out.index, undefined, out.selected);
    } catch (e) { toast(e.message, 4500); renderEditor(); }
}
// Operação sobre a pilha de layers (painel): fn(modo) devolve {mode, index?} (index = layer a escolher depois) ou só o modo.
export function edLayerDo(fn, kind) {
    const {live} = app;
    flushText();
    if (!live.mode) { toast('Corrija o arquivo antes de editar pelo editor', 3500); return; }
    if (live.parseError) { toast('O texto tem erros: corrija ou desfaça antes de editar pelo editor', 4000); return; }
    try {
        const out = fn(live.mode);
        edCommit(out.mode || out, kind, undefined, out.index);
    } catch (e) { toast(e.message, 4500); renderEditor(); }
}
const edPaint = () => { const {ed} = app; if (ed.sel.length) edDo((m, l) => setKeyColors(m, l, ed.frame, ed.sel, appliedColor()), 'paint'); };
export function edGoto(i) { app.ed.frame = Math.max(0, Math.min(i, edFrames().length - 1)); app.ed.fsel = [app.ed.frame]; edSeek(); renderEditor(); const f = edFrames()[app.ed.frame]; if (f) revealTime(f.t); }
// Clique numa miniatura: simples = vai para o quadro; Shift = intervalo desde o quadro atual; Ctrl/Cmd = soma ou tira da seleção.
function edPick(i, e) {
    const {ed} = app;
    if (e.shiftKey) { ed.fsel = range(Math.min(ed.frame, i), Math.max(ed.frame, i)); renderEditor(); }
    else if (e.ctrlKey || e.metaKey) {
        const has = ed.fsel.includes(i), next = has ? ed.fsel.filter((k) => k !== i) : [...ed.fsel, i].sort((a, b) => a - b);
        ed.fsel = next.length ? next : [ed.frame];
        renderEditor();
    } else edGoto(i);
}

export function renderSel() {
    const {ed, live} = app;
    const cur = edFrames()[ed.frame], own = cur ? cur.keys : {};
    for (const [id, el] of live.els) {
        el.setAttribute('aria-pressed', String(ed.sel.includes(id))); el.classList.toggle('outline-2', ed.sel.includes(id)); el.classList.toggle('outline-offset-1', ed.sel.includes(id)); el.classList.toggle('outline-white', ed.sel.includes(id));
        const dot = el.querySelector('[data-dot]');
        if (dot) dot.style.display = id in own ? '' : 'none';
    }
    const n = ed.sel.length;
    $('edTarget').textContent = n === 0 ? 'nenhuma tecla selecionada' : n === 1 ? (live.labels[ed.sel[0]] || ed.sel[0]) : `${n} teclas`;
    $('edOff').disabled = $('edClear').disabled = n === 0;
    renderGradient();   // o alvo do gradiente (selecionadas ou todas) acompanha a seleção
}

export function drawThumb(canvas, colors, keys = app.live.keys) {
    const g = canvas.getContext('2d');
    g.fillStyle = '#111317'; g.fillRect(0, 0, canvas.width, canvas.height);
    for (const k of keys) {
        g.fillStyle = colors[k.id] || '#22252b';
        g.fillRect(Math.round(2 + k.u0 * 4), Math.round(2 + k.row * 4), Math.max(2, Math.round(k.w * 4) - 1), 3);
    }
}

export function renderEditor() {
    const {live, ed} = app;
    if (!live.mode) return;
    syncLayer();
    const fr = edFrames(), n = fr.length, has = n > 0, L = curLayer();
    const formula = L?.type === 'formula' && framesLayerIndex(live.mode) >= 0;   // há outra layer para pintar; sem nenhuma, a oferta é criar uma
    ed.frame = Math.max(0, Math.min(ed.frame, Math.max(0, n - 1)));
    // Layer de fórmula: não há o que pintar aqui (o código se edita no texto), então as ferramentas de cor somem.
    $('edColor').style.display = $('edGrad').style.display = formula ? 'none' : '';
    $('edEmptyMsg').textContent = formula ? 'Layer de fórmula: escolha uma layer de quadros para pintar.' : 'Este arquivo não tem camada de quadros.';
    $('edCreate').style.display = formula ? 'none' : '';
    $('edEmpty').style.display = has ? 'none' : 'flex';
    $('edStrip').style.display = has ? 'flex' : 'none';
    $('edControls').style.display = has ? 'flex' : 'none';
    $('edLayerName').textContent = L ? '· ' + L.name : '';
    $('edInterp').disabled = !has;
    if (has) $('edInterp').value = L.interp;
    if (document.activeElement !== $('edDuration')) $('edDuration').value = live.mode.duration;
    $('edUndo').disabled = !ed.hist.canUndo; $('edRedo').disabled = !ed.hist.canRedo;
    renderLayers();
    renderProps();
    renderTimeline();
    if (has) {
        const strip = $('edStrip');
        const wasIn = strip.contains(document.activeElement);
        strip.textContent = '';
        const sample = layerSampler(live.mode, ed.layer, live.keys);
        fr.forEach((f, i) => {
            const b = document.createElement('button');
            b.className = 'flex shrink-0 cursor-grab select-none flex-col items-center gap-1 rounded-md border p-1 text-[12px] outline-offset-2 ' + (i === ed.frame ? 'border-accent bg-input text-ink' : ed.fsel.includes(i) ? 'border-accent bg-accent-soft text-ink' : 'border-line bg-input text-muted');
            b.setAttribute('aria-pressed', String(ed.fsel.includes(i))); if (i === ed.frame) b.setAttribute('aria-current', 'true'); b.setAttribute('aria-label', `Quadro ${i + 1}, ${f.t.toFixed(2)} s`);
            b.dataset.frame = i; b.title = 'Arraste para reordenar (ou Alt+←/→)';
            const c = document.createElement('canvas'); c.width = 66; c.height = 26; c.className = 'rounded-[3px]';
            drawThumb(c, sample(f.t));
            b.append(c, Object.assign(document.createElement('span'), {textContent: `${i + 1} · ${f.t.toFixed(2)} s`}));
            b.onclick = (e) => edPick(i, e);
            strip.appendChild(b);
        });
        revealInStrip(strip, strip.children[ed.frame]);
        if (wasIn) strip.children[ed.frame]?.focus({preventScroll: true});
        $('edIdx').textContent = `Quadro ${ed.frame + 1}/${n}`;
        if (document.activeElement !== $('edTime')) $('edTime').value = fr[ed.frame].t;
        $('edPrev').disabled = ed.frame <= 0; $('edNext').disabled = ed.frame >= n - 1;
        $('edDel').disabled = n <= 1; $('edPaste').disabled = !ed.clip;
        ed.fsel = ed.fsel.filter((k) => k < n); if (!ed.fsel.length) ed.fsel = [ed.frame];
        renderFillLabel();
        $('edDup').textContent = ed.fsel.length > 1 ? `Duplicar ${ed.fsel.length}` : 'Duplicar';
        $('edDel').textContent = ed.fsel.length > 1 ? `Excluir ${ed.fsel.length}` : 'Excluir';
        $('edDel').disabled = n <= 1 || ed.fsel.length >= n;   // a layer sempre fica com um quadro
    }
    $('edBriV').textContent = ed.bri + '%';
    [...$('edSwatches').children].forEach((b) => b.classList.toggle('outline-2', b.dataset.c === ed.color));
    renderSel();
}

export function edUndo(redo) {
    const {live, ed, store} = app;
    flushText();
    const cur = $('liveText').value, prev = redo ? ed.hist.redo(cur) : ed.hist.undo(cur);
    if (prev === null) return;
    if (store.behind.has(prev)) { store.behind.set(cur, store.opened); store.opened = store.behind.get(prev); }
    $('liveText').value = prev; ed.lastKind = '';
    applyLiveText(prev); syncLayer(); ed.frame = Math.min(ed.frame, Math.max(0, edFrames().length - 1));
    edSeek(); renderEditor();
}

export function bindEditor() {
    const {ed, live} = app;
    // paleta (a mesma do rodapé de LED + preto = apagar)
    ED_SWATCHES.forEach((c) => {
        const b = document.createElement('button');
        b.dataset.c = c; b.title = c === '#000000' ? 'Preto (LED apagado)' : c; b.setAttribute('aria-label', 'Cor ' + c);
        b.className = 'size-[22px] cursor-pointer rounded-full border border-line outline-white outline-offset-1';
        b.style.background = c;
        b.onclick = () => { ed.color = c; $('edPicker').value = c; renderEditor(); edPaint(); };
        $('edSwatches').appendChild(b);
    });
    $('edPicker').oninput = (e) => { ed.color = e.target.value; renderEditor(); edPaint(); };
    $('edBri').oninput = (e) => { ed.bri = +e.target.value; renderEditor(); edPaint(); };

    $('edFill').onclick = () => edDo((m, l) => setKeyColors(m, l, ed.frame, live.keys.map((k) => k.id), appliedColor()), 'fill');
    $('edOff').onclick = () => edDo((m, l) => setKeyColors(m, l, ed.frame, ed.sel, '#000000'), 'off');
    $('edClear').onclick = () => edDo((m, l) => clearKeys(m, l, ed.frame, ed.sel), 'clear');
    bindGradient(edDo);
    bindReorder(edDo);
    bindLayers(edLayerDo, selectLayer);
    bindProps(edLayerDo);
    bindTimeline({edDo, selectLayer, edGoto, pick: () => renderEditor()});
    $('edSelAll').onclick = () => { ed.sel = live.keys.map((k) => k.id); renderSel(); };
    $('edSelNone').onclick = () => { ed.sel = []; renderSel(); };
    $('edCreate').onclick = () => edDo((m) => m, 'create');

    $('edPrev').onclick = () => edGoto(ed.frame - 1);
    $('edNext').onclick = () => edGoto(ed.frame + 1);
    $('edNew').onclick = () => edDo((m, l) => addFrame(m, l, ed.frame, live.keys), 'new');
    $('edDup').onclick = () => edDo((m, l) => (ed.fsel.length > 1 ? duplicateFrames(m, l, ed.fsel) : duplicateFrame(m, l, ed.frame)), 'dup');
    // Preencher: por padrão IGUALA esta layer à maior (mesmos quadros nos mesmos instantes, mesma duração); se já é a maior, cria N
    // quadros interpolados (um total, repartido entre os intervalos selecionados).
    $('edFillFrames').onclick = () => edDo((m, l) => (fillDeficit(m, l) > 0 ? matchLayer(m, l, live.keys) : fillFramesTo(m, l, ed.fsel, fillN(), live.keys)), 'fillframes');
    $('edFillN').oninput = () => renderFillLabel();
    // Transição: tipo (a lista vem de framedit.js), direção (só o gradiente usa) e N por intervalo.
    for (const t of TRANSITIONS) $('edTransType').add(new Option(t.label, t.id));
    $('edTransType').value = 'smooth';
    $('edTransType').onchange = () => document.querySelectorAll('[data-trans-angle]').forEach((el) => el.classList.toggle('hidden', $('edTransType').value !== 'wipe'));
    $('edTransition').onclick = () => {
        const n = Math.max(1, Math.min(60, Math.round(+$('edTransN').value) || 1)), angle = ((Math.round(+$('edTransAngle').value) || 0) % 360 + 360) % 360;
        edDo((m, l) => transitionFrames(m, l, ed.fsel, n, $('edTransType').value, angle, live.keys), 'transition');
    };
    // A roda do mouse rola a faixa de quadros na horizontal (sem Shift); rolagem horizontal do touchpad segue como está.
    $('edStrip').addEventListener('wheel', (e) => {
        const strip = e.currentTarget;
        if (e.ctrlKey || Math.abs(e.deltaX) > Math.abs(e.deltaY) || strip.scrollWidth <= strip.clientWidth) return;
        strip.scrollLeft += e.deltaY; e.preventDefault();
    }, {passive: false});
    // Com vários selecionados, Excluir apaga todos e pede confirmação (um só apaga direto, como sempre; Ctrl+Z desfaz).
    $('edDel').onclick = async () => {
        const sel = [...ed.fsel];
        if (sel.length < 2) { edDo((m, l) => ({mode: deleteFrame(m, l, ed.frame), index: Math.max(0, ed.frame - 1)}), 'del'); return; }
        const c = await ask(`Excluir ${sel.length} quadros?`, `Os ${sel.length} quadros selecionados serão apagados desta layer. Ctrl+Z desfaz.`, ['Excluir', 'Cancelar']);
        if (c === 'Excluir') edDo((m, l) => deleteFrames(m, l, sel), 'del');
    };
    $('edCopy').onclick = () => { const f = edFrames()[ed.frame]; if (!f) return; ed.clip = {...f.keys}; renderEditor(); toast(`${Object.keys(ed.clip).length} cor(es) copiada(s)`); };
    $('edPaste').onclick = () => edDo((m, l) => setKeyMap(m, l, ed.frame, ed.clip), 'paste');
    $('edTime').onchange = (e) => edDo((m, l) => setFrameTime(m, l, ed.frame, +e.target.value), 'time');
    $('edInterp').onchange = (e) => edDo((m, l) => setLayerOption(m, l, 'interp', e.target.value), 'opt');
    $('edDuration').onchange = (e) => edDo((m) => setLayerOption(m, 'modo', 'duration', +e.target.value), 'opt');

    $('edUndo').onclick = () => edUndo(false);
    $('edRedo').onclick = () => edUndo(true);
    $('liveKbWrap').onmousedown = (e) => { if (e.target === e.currentTarget || e.target.id === 'liveKb') { ed.sel = []; renderSel(); } };
    document.addEventListener('mouseup', () => { ed.drag = false; });
    document.addEventListener('keydown', (e) => {
        if (modalIsOpen() || app.view !== 'live' || /^(SELECT|TEXTAREA)$/.test(e.target.tagName) || (e.target.tagName === 'INPUT' && !/^(range|color)$/.test(e.target.type))) return;
        if (e.key === 'Escape') { ed.sel = []; renderSel(); }
        else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); edUndo(e.shiftKey); }
        else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') { e.preventDefault(); edUndo(true); }
    });
}
