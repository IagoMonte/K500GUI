// Galeria: as animações salvas, com prévia; clicar abre no editor. Aqui também se salva a animação aberta.
import {Gallery, LiveSave} from '../wailsjs/go/main/App';
import {$, toast} from './ui.js';
import {app, blocked} from './store.js';
import {parseLiveMode, cssColor} from './livemode.js';
import {buildKeys} from './effects.js';
import {unsavedAnimation} from './model.js';
import {blankAnimation, nextAnimationName} from './framedit.js';
import {ask} from './modal.js';
import {persist} from './session.js';
import {applyLiveText} from './live-preview.js';
import {drawThumb} from './live-editor.js';

export async function refreshGallery() {
    if (!app.onDisk) return;
    const {store} = app, {thumbnailer} = app.renderers;
    const listing = ++store.listing;
    let items;
    try { items = await Gallery(); } catch (e) { toast('Galeria: ' + e, 5000); return; }
    if (listing !== store.listing) return;
    const grid = $('liveGallery'), keys = buildKeys(app.layouts[app.state.size]);
    grid.textContent = '';
    if (!items.length) grid.append(Object.assign(document.createElement('span'), {textContent: 'Nenhuma animação salva', className: 'col-span-full text-[12px] text-muted'}));
    const cards = items.map(({file, text}) => {
        const b = document.createElement('button');
        b.className = 'flex min-w-0 cursor-pointer flex-col items-center gap-1 rounded-md border border-line bg-input p-1 text-[12px] text-ink hover:border-accent';
        b.dataset.file = file; b.title = file;
        const c = document.createElement('canvas'); c.width = 66; c.height = 26; c.className = 'w-full rounded-[3px]';
        drawThumb(c, {}, keys);
        b.append(c, Object.assign(document.createElement('span'), {textContent: file, className: 'w-full truncate'}));
        b.onclick = () => openAnimation(file);
        grid.appendChild(b);
        return {b, c, file, text};
    });
    for (const {b, c, file, text} of cards) {   // prévias uma a uma: um arquivo travado não segura os outros botões
        if (listing !== store.listing) return;
        try {
            const mode = parseLiveMode(text);
            thumbnailer.reset();
            const r = await thumbnailer.call({op: 'frame', mode, keys, t: mode.duration / 4}, 800);
            const colors = {};
            keys.forEach((k, i) => { const v = cssColor(r.colors[i]); if (v !== 'transparent') colors[k.id] = v; });
            drawThumb(c, colors, keys);
        } catch (e) { b.title = `${file} (sem prévia: ${e.message})`; }
    }
}
export function replaceText(text) {
    clearTimeout(app.live.debounce);
    app.store.behind.set($('liveText').value, app.store.opened);
    app.ed.hist.push($('liveText').value);   // Desfazer traz de volta o que estava no campo
    $('liveText').value = text;
    applyLiveText(text);
}
// Antes de trocar o texto do campo: o que não está salvo em lugar nenhum só sai com a sua escolha.
export async function confirmReplace() {
    if (!app.onDisk) return true;
    let items;
    try { items = await Gallery(); } catch (e) { toast('Galeria: ' + e, 5000); return false; }
    if (!unsavedAnimation($('liveText').value, app.sample, items)) return true;
    const c = await ask('A animação atual não está salva', 'Abrir outra troca o texto do campo. O que fazer com o atual?', ['Salvar', 'Descartar', 'Cancelar']);
    if (c === 'Salvar') return saveAnimation();
    return c === 'Descartar';
}
export async function openAnimation(file) {
    if (!(await confirmReplace())) return;
    let text;
    try { text = (await Gallery()).find((i) => i.file === file)?.text; } catch (e) { toast('Galeria: ' + e, 5000); return; }
    if (text === undefined) { toast(file + ' não está mais na galeria', 4000); refreshGallery(); return; }
    replaceText(text);
    const {live, store} = app;
    store.opened = live.parseError ? null : {file, name: live.mode.name};
    persist();
    toast(live.parseError ? `${file}: arquivo inválido (veja os erros)` : 'Aberta: ' + file);
}
// Animação limpa para começar do zero. Não grava na galeria: o que não está salvo em lugar nenhum pergunta
// Salvar/Descartar/Cancelar na próxima troca, como qualquer outra animação.
export async function newAnimation() {
    if (!(await confirmReplace())) return;
    let items = [];
    try { items = await Gallery(); } catch { /* sem galeria: o nome só pode repetir o de algo que não vemos */ }
    const names = items.map(({text}) => { try { return JSON.parse(text).name; } catch { return ''; } });
    replaceText(blankAnimation(nextAnimationName(names)));
    app.store.opened = null;
    persist();
    toast('Animação nova: pinte as teclas e use Salvar para guardar');
}

export async function saveAnimation() {
    if (blocked()) return false;
    const {live, store} = app;
    const text = $('liveText').value;
    clearTimeout(live.debounce);
    applyLiveText(text);
    if (live.parseError) { toast('Corrija o arquivo antes de salvar (veja os erros)', 4000); return false; }
    const name = live.mode.name, same = store.opened && store.opened.name === name ? store.opened.file : '';
    try {
        let file;
        try { file = await LiveSave(text, same, !!same); } catch (e) {
            const msg = String(e.message || e);
            if (!msg.includes('já existe')) throw e;
            if (await ask('Substituir a animação salva?', msg + '. O arquivo antigo será perdido.', ['Substituir', 'Cancelar']) !== 'Substituir') return false;
            file = await LiveSave(text, '', true);
        }
        store.opened = {file, name};
        persist();
        toast('Salva: ' + file);
        await refreshGallery();
        return true;
    } catch (e) { toast('Não salvou: ' + (e.message || e), 5000); return false; }
}

export function bindGallery() {
    $('liveSave').onclick = saveAnimation;
    $('liveNew').onclick = () => newAnimation();
    $('liveText').addEventListener('paste', () => { app.store.opened = null; });
}
