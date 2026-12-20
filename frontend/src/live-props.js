// Inspetor › aba Layer e propriedades do arquivo (aba Arquivo): nome, mistura e opacidade da layer escolhida; nome e fps do modo.
// A interpolação e o loop (edInterp, edDuration) têm os ouvintes em live-editor.js; aqui só há o que é da pilha de layers.
import {$} from './ui.js';
import {app} from './store.js';
import {setLayerProp, setLayerOption} from './framedit.js';
import {commitRename} from './live-layers.js';

let edLayerDo = () => {};
const cur = () => app.live.mode?.layers[app.ed.layer] ?? null;

export function renderProps() {
    const {live} = app, L = cur(), ae = document.activeElement;
    $('edPropTitle').textContent = L ? L.name : '';
    for (const id of ['edPropName', 'edPropBlend', 'edPropOpacity']) $(id).disabled = !L;
    $('edInterp').disabled = L?.type !== 'frames';
    if (L) {
        if (ae !== $('edPropName')) $('edPropName').value = L.name;
        $('edPropType').textContent = L.type === 'formula' ? 'fórmula (ƒ)' : 'quadros (▦)';
        $('edPropBlend').value = L.blend;
        if (ae !== $('edPropOpacity')) $('edPropOpacity').value = Math.round(L.opacity * 100);
        $('edPropOpv').textContent = Math.round(L.opacity * 100) + '%';
    }
    if (live.mode) {
        if (ae !== $('edModeName')) $('edModeName').value = live.mode.name ?? '';
        if (ae !== $('edModeFps')) $('edModeFps').value = live.mode.fps;
    }
}

export function bindProps(applyLayerEdit) {
    edLayerDo = applyLayerEdit;
    const op = (key, value, kind) => { const i = app.ed.layer; if (i >= 0) edLayerDo((m) => setLayerProp(m, i, key, value), kind); };
    $('edPropBlend').onchange = (e) => op('blend', e.target.value, 'blend');
    $('edPropOpacity').oninput = (e) => op('opacity', +e.target.value / 100, 'prop');   // arrastar o slider é uma edição só no Desfazer
    const rename = () => { if (!commitRename(app.ed.layer, $('edPropName').value)) $('edPropName').value = cur()?.name ?? ''; };
    $('edPropName').onchange = rename;
    $('edPropName').onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); rename(); } };
    $('edModeName').onchange = (e) => { edLayerDo((m) => setLayerOption(m, 'modo', 'name', e.target.value), 'modename'); renderProps(); };
    $('edModeFps').onchange = (e) => { edLayerDo((m) => setLayerOption(m, 'modo', 'fps', +e.target.value), 'modefps'); renderProps(); };
}
