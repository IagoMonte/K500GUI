// Seleção global (clique fora, Esc) e remap apertando a tecla no teclado físico.
import {app} from './store.js';
import {modalIsOpen} from './modal.js';
import {fitKb} from './keyboard.js';
import {renderKeyInfo, assignAction} from './keyinfo.js';
import {render} from './render.js';

const MODS = /^(Shift|Control|Alt|Meta)(Left|Right)$/;

export function bindRemap() {
    window.addEventListener('resize', () => { fitKb(); renderKeyInfo(); });
    // Anel de foco só para quem navega pelo teclado: o mouse o desliga.
    document.addEventListener('keydown', (e) => { if (/^(Tab|Arrow\w+|Enter| )$/.test(e.key)) document.documentElement.dataset.kbd = ''; }, true);
    document.addEventListener('pointerdown', () => { delete document.documentElement.dataset.kbd; }, true);
    window.addEventListener('scroll', () => { if (app.sel.length) renderKeyInfo(); }, true);
    document.addEventListener('mousedown', (e) => {
        // botões e campos cuidam de si: redesenhar no mousedown destruiria o botão antes do clique
        const keep = e.composedPath().some((el) => el.matches?.('button, input, select, label, [data-del], #keyInfo, #actionsPanel, .key, .border-t.bg-panel'));
        if (app.sel.length && !keep) { app.sel = []; render(); }
    });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && app.sel.length) { app.sel = []; render(); } });

    // Remap pelo teclado: com UMA tecla selecionada, apertar outra tecla atribui a ação dela (W vira Q).
    // Esc cancela a seleção (fica de fora). Modificadores só valem ao SOLTAR e se nada foi clicado enquanto
    // estavam apertados: senão Shift/Ctrl+clique (selecionar várias teclas) remapearia a tecla selecionada.
    let heldMod = null;
    // Com o foco numa tecla/aba/item (navegação por teclado), Enter, Espaço, Tab, setas e modificadores navegam: não remapeiam.
    const navigating = (e) => e.target.closest?.('[role=button],[role=option],[role=tab],[tabindex]') && (MODS.test(e.code) || /^(Enter|NumpadEnter|Space|Tab|Arrow\w+)$/.test(e.code));
    const canRemap = (e) => !modalIsOpen() && !app.macroEditing && app.view === 'profile' && app.sel.length === 1 && !/^(INPUT|SELECT|TEXTAREA|BUTTON)$/.test(e.target.tagName) && !navigating(e);
    document.addEventListener('mousedown', () => { if (heldMod) heldMod.used = true; }, true);
    document.addEventListener('keydown', (e) => {
        if (!canRemap(e) || e.repeat) return;
        if (MODS.test(e.code)) { heldMod = {code: e.code, used: false}; return; }
        if (heldMod) heldMod.used = true;
        if (e.ctrlKey || e.altKey || e.metaKey) return;
        const aid = app.codes[e.code];
        if (!aid) return;
        e.preventDefault();
        assignAction([app.sel[0]], aid);
    });
    document.addEventListener('keyup', (e) => {
        if (!heldMod || heldMod.code !== e.code) return;
        const {used} = heldMod;
        heldMod = null;
        if (!used && canRemap(e) && app.codes[e.code]) assignAction([app.sel[0]], app.codes[e.code]);
    });
    // Soltar um modificador depois de trocar de janela (Super+número) não pode remapear nada.
    window.addEventListener('blur', () => { heldMod = null; });
    // Clique de mouse não deixa o foco preso no botão (o remap por teclado ignora botões focados). Tab + Enter segue igual.
    document.addEventListener('click', (e) => { if (e.detail > 0 && !modalIsOpen()) e.target.closest?.('button')?.blur(); });
}
