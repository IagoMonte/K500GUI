import {start, assert, equal, $, key, click, mouse, press, toast} from '../harness.js';

export default {
    'clique seleciona, clique de novo tira, Ctrl+clique soma': async () => {
        const h = await start();
        click(key('Q'));
        equal(h.app.sel, ['Q'], 'uma');
        click(key('W'), {ctrlKey: true});
        equal(h.app.sel, ['Q', 'W'], 'duas');
        click(key('E'));
        click(key('E'));
        equal(h.app.sel, [], 'alterna');
    },
    'arrastar seleciona várias': async () => {
        const h = await start();
        mouse(key('Q'), 'mousedown');
        mouse(key('W'), 'mouseenter');
        mouse(key('E'), 'mouseenter');
        mouse(document, 'mouseup');
        equal(h.app.sel, ['Q', 'W', 'E'], 'arraste');
        assert(key('W').classList.contains('sel'), 'marcadas na tela');
    },
    'soltar uma ação numa tecla selecionada vale para a seleção toda': async () => {
        const h = await start();
        click(key('Q'));
        click(key('W'), {ctrlKey: true});
        const dataTransfer = new DataTransfer();
        dataTransfer.setData('text/plain', 'key.A');
        key('Q').dispatchEvent(new DragEvent('drop', {bubbles: true, cancelable: true, dataTransfer}));
        equal(h.app.state.profiles[0].keyMap, {Q: 'key.A', W: 'key.A'}, 'as duas');
        equal(key('Q').dataset.mod, '1', 'marca de modificada');
    },
    'trocar o formato redesenha e a cor segue a tecla': async () => {
        const h = await start();
        assert(!key('F1'), '60% não tem F1');
        click([...$('sizeSeg').children].find((b) => b.textContent === '100%'));
        assert(key('F1'), '100% tem');
        equal(h.app.state.size, '100%', 'estado');
    },
    'popover mostra a tecla, restaura o padrão e usa a cor global': async () => {
        const h = await start();
        click(key('Q'));
        press('keydown', 'KeyW');
        assert($('bindSel').textContent.includes('Alterada'), $('bindSel').textContent);
        $('bindSel').value = '';
        $('bindSel').dispatchEvent(new Event('change'));
        equal(h.app.state.profiles[0].keyMap, {}, 'restaurou');
        click(document.querySelectorAll('#swatches .sw')[0]);
        equal(h.app.state.profiles[0].led.keys, {Q: '#ff3b30'}, 'cor própria');
        click($('clearColor'));
        equal(h.app.state.profiles[0].led.keys, {}, 'voltou à global');
    },
    'ação que afeta o teclado todo avisa': async () => {
        const h = await start();
        const warn = h.app.actionList.find((a) => a.warn);
        click(key('Q'));
        click($('actionsToggle'));
        click(document.querySelector(`#actList [data-act="${warn.id}"]`));
        assert(toast().includes(warn.name), toast());
    },
    'painel de ações filtra por texto e categoria; sem seleção explica o que fazer': async () => {
        const h = await start();
        click($('actionsToggle'));
        $('actQ').value = 'reset';
        $('actQ').dispatchEvent(new Event('input'));
        equal([...$('actList').children].map((b) => b.dataset.act), ['sys.reset'], 'busca');
        equal(document.activeElement, $('actQ'), 'o foco fica na busca');
        click($('actList').firstElementChild);
        assert(toast().includes('Selecione uma tecla'), toast());
        $('actQ').value = '';
        $('actQ').dispatchEvent(new Event('input'));
        $('actCat').value = 'Sistema';
        $('actCat').dispatchEvent(new Event('change'));
        assert([...$('actList').children].every((b) => b.title.startsWith('Sistema')), 'categoria');
        equal(h.app.state.profiles[0].keyMap, {}, 'nada atribuído');
    },
};
