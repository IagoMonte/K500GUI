// Testes unitários dos módulos da UI num Chromium (DOM de verdade), sem Go e sem a janela do Wails.
// Cada caso roda numa página recém-carregada: os módulos guardam estado e não podem vazar entre casos.
//   unit.html            -> publica em window.__cases os nomes ("arquivo::caso")
//   unit.html?case=NOME  -> roda o caso e publica window.__result = {ok, error}
import '../src/style.css';
import {clone} from '../src/model.js';
import {app} from '../src/store.js';
import {bindAll, load} from '../src/boot.js';
import indexHtml from '../index.html?raw';

const files = import.meta.glob('./cases/*.js', {eager: true});
const cases = new Map();
for (const [path, mod] of Object.entries(files)) {
    const file = path.split('/').pop().replace('.js', '');
    for (const [name, fn] of Object.entries(mod.default)) cases.set(`${file}::${name}`, fn);
}

export function assert(ok, msg) { if (!ok) throw new Error(msg); }
export function equal(got, want, msg) {
    const g = JSON.stringify(got), w = JSON.stringify(want);
    if (g !== w) throw new Error(`${msg}: veio ${g}, esperado ${w}`);
}
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export async function until(fn, msg, ms = 2000) {
    const end = performance.now() + ms;
    while (!fn()) { if (performance.now() > end) throw new Error('não aconteceu: ' + msg); await sleep(10); }
}
export const $ = (id) => document.getElementById(id);
export const key = (id, board = 'kb') => $(board).querySelector(`[data-k="${CSS.escape(id)}"]`);
export const mouse = (el, type, extra = {}) => el.dispatchEvent(new MouseEvent(type, {bubbles: true, cancelable: true, composed: true, ...extra}));
// Solta no document: apertar numa tecla redesenha o teclado, e o mouseup cai no elemento novo, não no antigo.
export const click = (el, extra = {}) => { mouse(el, 'mousedown', extra); mouse(document.body, 'mouseup', extra); el.click(); };
export const press = (type, code, extra = {}) => document.body.dispatchEvent(new KeyboardEvent(type, {bubbles: true, cancelable: true, code, key: code, ...extra}));
export const toast = () => $('toast').textContent;
export const modalTitle = () => ($('permModal').classList.contains('flex') ? $('permTitle').textContent : null);
export async function answer(label) {
    await until(() => modalTitle() !== null, 'o modal abrir');
    [...$('permBtns').children].find((b) => b.textContent === label).click();
    await sleep(20);
}

export const SAMPLE = JSON.stringify({format: 'k500gui-livemode', version: 1, name: 'Exemplo', fps: 30, duration: 2, layers: [{type: 'formula', name: 'c', code: 'return null;'}]});
export const animation = (name, extra = {}) => JSON.stringify({format: 'k500gui-livemode', version: 1, name, fps: 30, duration: 2, layers: [{type: 'formula', name: 'c', code: 'return null;'}], ...extra});

// Sobe a UI inteira sobre um Go falso. api = troca métodos; session = null simula um boot sem nada salvo.
// calls[método] guarda os argumentos de cada chamada (cópia do que foi mandado no momento).
export async function start({api = {}, session = {}, fixtures = window.__fixtures} = {}) {
    const calls = {}, events = {};
    const initial = clone(fixtures.initial);
    const boot = session === null ? null : {...clone(initial), tab: initial.profiles[0].name, draft: null, liveText: '', liveFile: '', liveName: '', warning: '', ...session};
    const gallery = [];
    const defaults = {
        Layouts: () => clone(fixtures.layouts), Sizes: () => [...fixtures.sizes], Modes: () => clone(fixtures.modes),
        Actions: () => clone(fixtures.actions), MacroKeys: () => clone(fixtures.macroKeys), CheckMacro: (m) => ({bytes: m.steps.length * 2, max: 124, error: ''}), KeyData: () => clone(fixtures.keyData), BrowserCodes: () => clone(fixtures.codes),
        InitialState: () => clone(initial), LoadSession: () => clone(boot), SaveSession: () => {}, SaveProfile: () => '',
        RenameProfile: () => {}, DeleteProfile: () => {}, Apply: () => '/tmp/export', AnswerPermission: () => {},
        UdevRuleInstalled: () => false, RemoveUdevRule: () => {}, Gallery: () => clone(gallery),
        LiveSave: (text) => { const file = JSON.parse(text).name + '.k5live'; gallery.push({file, text}); return file; },
        LiveSend: () => {}, LiveStop: () => {}, LiveStatus: () => ({running: true, state: 'stopped'}),
    };
    const impl = {...defaults, ...api};
    window.go = {main: {App: Object.fromEntries(Object.keys(impl).map((m) => [m, async (...args) => {
        (calls[m] ||= []).push(args.length ? clone(args) : []);
        return impl[m](...args);
    }]))}};
    window.runtime = {EventsOnMultiple: (name, cb) => { events[name] = cb; return () => {}; }};

    // Renderizador falso: tudo apagado, sem worker. O motor das fórmulas tem os próprios testes (test/).
    const renderer = () => ({
        calls: [], resets: 0,
        reset() { this.resets++; },
        async call(msg) {
            this.calls.push(msg);
            if (msg.op === 'export') return {frames: [{Q: [1, 2, 3]}], errors: []};
            return {colors: msg.keys.map(() => ({r: 0, g: 0, b: 0, a: 0})), errors: []};
        },
    });
    app.renderers = {previewer: renderer(), exporter: renderer(), thumbnailer: renderer()};
    app.sample = SAMPLE;
    bindAll();
    await load();
    return {app, calls, events, gallery, initial};
}

const params = new URLSearchParams(location.search);
const wanted = params.get('case');
window.__cases = [...cases.keys()];
if (wanted) {
    const html = new DOMParser().parseFromString(indexHtml, 'text/html');
    html.querySelectorAll('script').forEach((s) => s.remove());
    document.body.innerHTML = html.body.innerHTML;
    const stray = [];
    addEventListener('error', (e) => stray.push(e.message));
    addEventListener('unhandledrejection', (e) => stray.push(String(e.reason?.stack || e.reason)));
    window.prompt = () => null;
    try {
        window.__fixtures = await (await fetch('./.fixtures.json')).json();
        await cases.get(wanted)();
        await sleep(20);
        assert(!stray.length, 'erros soltos na página: ' + stray.join(' | '));
        window.__result = {ok: true};
    } catch (e) {
        window.__result = {ok: false, error: String(e?.stack || e)};
    }
}
