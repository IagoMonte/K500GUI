// Liga os eventos da tela e carrega o que vem do Go.
import {Layouts, Sizes, InitialState, Modes, Actions, KeyData, BrowserCodes, MacroKeys, LoadSession} from '../wailsjs/go/main/App';
import {$, toast} from './ui.js';
import {app} from './store.js';
import {clone} from './model.js';
import {bindModal} from './modal.js';
import {bindKeyDrag, fitKb} from './keyboard.js';
import {renderKeyInfo} from './keyinfo.js';
import {bindCompact} from './compact.js';
import {renderTimeline} from './live-timeline.js';
import {bindAnim} from './anim.js';
import {bindLivePreview, bindLiveResize, applyLiveText, fitLiveKb} from './live-preview.js';
import {bindGallery} from './live-gallery.js';
import {bindLiveService} from './live-service.js';
import {bindEditor} from './live-editor.js';
import {bindRemap} from './remap.js';
import {bindActionsPanel} from './actions-panel.js';
import {bindLed} from './led.js';
import {bindMacros} from './macros.js';
import {bindLayout, fitLiveView} from './live-layout.js';
import {bindApply, refreshRuleButton} from './apply.js';
import {render} from './render.js';

// A ordem importa: listeners do mesmo evento rodam na ordem em que foram registrados (o Esc limpa a seleção
// antes de o remap olhar para ela).
export function bindAll() {
    bindCompact(() => { fitKb(); renderKeyInfo(); fitLiveKb(); fitLiveView(); if (app.view === 'live') renderTimeline(); });
    bindModal(); bindKeyDrag(); bindAnim(); bindLivePreview(); bindGallery(); bindLiveService(); bindEditor();
    bindLiveResize(); bindLayout(); bindRemap(); bindActionsPanel(); bindLed(); bindMacros(); bindApply();
}

export async function load() {
    let modes;
    [app.layouts, app.sizes, app.saved, modes, app.actionList, app.keyData, app.codes, app.macroKeys] = await Promise.all([Layouts(), Sizes(), InitialState(), Modes(), Actions(), KeyData(), BrowserCodes(), MacroKeys()]);
    app.actionList.forEach((a) => { app.actionById[a.id] = a; });
    // Seletor de modo montado do Go: só existe o que o teclado tem (estático + 21 efeitos nativos).
    for (const m of modes) $('ledMode').add(new Option(m.label, m.key));
    // Sem o binding (prints e testes de UI) fica o estado de exemplo e nada vai para o disco.
    let boot = null, bootError = '';
    if (window.go?.main?.App?.LoadSession) {
        try { boot = await LoadSession(); } catch (e) { bootError = app.broken = 'Não carreguei o que estava salvo (nada será gravado): ' + e; }
    }
    if (boot) app.saved = {size: boot.size, profiles: boot.profiles, macros: boot.macros};
    app.state = clone(app.saved);
    if (boot) {
        app.cur = Math.max(0, app.state.profiles.findIndex((p) => p.name === boot.tab));
        const d = boot.draft ? app.state.profiles.findIndex((p) => p.name === boot.draft.name) : -1;
        if (d >= 0) { app.state.profiles[d] = boot.draft; app.cur = d; }
    }
    $('liveText').value = app.sample;
    applyLiveText(app.sample);
    if (boot?.liveText) { $('liveText').value = boot.liveText; applyLiveText(boot.liveText); }   // texto quebrado: o preview fica no exemplo
    if (boot?.liveFile) app.store.opened = {file: boot.liveFile, name: boot.liveName};
    app.onDisk = !!boot;
    render();
    if (bootError || boot?.warning) toast(bootError || boot.warning, 15000);
    refreshRuleButton();
}
