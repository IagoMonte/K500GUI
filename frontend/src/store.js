// Estado compartilhado entre os módulos da UI e as consultas sobre ele. saved = o que está em disco; state = o que está na tela.
import {History, defaultStops} from './framedit.js';
import {isDirty, effectiveAction} from './model.js';
import {toast} from './ui.js';

export const app = {
    // vêm do Go no boot
    layouts: null, sizes: null, saved: null, state: null, actionList: null, actionById: {}, keyData: null, codes: null, macroKeys: [],
    macroEditing: false,   // o editor de macro está aberto (o remap pelo teclado fica quieto)
    cur: 0, sel: [], selMacro: 0, dragging: false, actionsOpen: false,
    view: 'profile',   // 'profile' | 'live' (aba Live mode, visual.md §4)
    labels: {},        // id -> rótulo, preenchido ao renderizar o teclado
    onDisk: false,     // só depois de carregar: nunca gravar por cima do que não foi lido
    broken: '',        // o carregamento falhou: a tela é de exemplo e nada pode ir para o disco
    sample: '',        // animação de exemplo do live mode
    renderers: null,   // {previewer, exporter, thumbnailer}: os workers das fórmulas (main.js)

    // ---- aba Live mode ----
    live: {solo: '', labels: {}, rev: 0, errors: [], drawing: false, again: false, hung: -1, mode: null, compiled: null, parseError: '', errSig: null, keys: [], els: new Map(), t: 0, playing: false, speed: 1, raf: 0, last: 0, debounce: 0, size: null},
    // opened = animação aberta/salva por último: enquanto o nome dela não muda, salvar grava no mesmo arquivo.
    store: {opened: null, listing: 0, behind: new Map()},   // behind: texto -> animação que era a aberta com ele
    svc: {st: null, err: '', busy: false, preparing: false, timer: 0, inflight: Promise.resolve()},   // inflight: o LiveSend em andamento
    ed: {layer: -1, layerName: '', perLayer: new Map(), frame: 0, fsel: [0], sel: [], color: '#ff3b30', bri: 100, clip: null, hist: new History(200), grad: {stops: defaultStops(), sel: 0, angle: 0, bri: 100, motion: 'none', cycles: 1, reverse: false, last: null}, lastKind: '', lastAt: 0, drag: false},
};

export const P = () => app.state.profiles[app.cur];
export const keyEls = () => [...document.querySelectorAll('#kb .key')];
export const keyEl = (id) => keyEls().find((k) => k.dataset.k === id);
export const name = (id) => app.labels[id] || id;

// ---- keyMap: dados por tecla vêm do Go (célula, ação da base, ação natural) ----
export const info = (id) => (app.keyData[app.state.size] || {})[id] || {editable: false, base: '', natural: ''};
export const actionName = (aid) => (app.actionById[aid] || {name: aid}).name;
export const effective = (id) => effectiveAction(P(), id, info(id));

export const dirtyAt = (i) => isDirty(app.state.profiles[i], app.saved.profiles[i]);
export const blocked = () => { if (app.broken) toast(app.broken, 8000); return !!app.broken; };

// Uma ação de perfil por vez: clique repetido enquanto o Go trabalha não faz nada.
let busy = false;
export const once = (fn) => async (...args) => {
    if (busy) return;
    busy = true;
    try { await fn(...args); } finally { busy = false; }
};
