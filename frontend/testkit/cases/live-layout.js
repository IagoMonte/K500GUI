import {start, assert, equal, $, click, sleep} from '../harness.js';
import {setView} from '../../src/live-preview.js';
import {sizes, setSize, setInspectorTab, DEFAULTS, LIMITS} from '../../src/live-layout.js';

const KEY = 'k500gui.live.layout';
const open = async () => { localStorage.removeItem(KEY); const h = await start(); setView('live'); return h; };
const split = (n) => document.querySelector(`[data-split="${n}"]`);
const ptr = (type, x, y, el = document) => el.dispatchEvent(new PointerEvent(type, {bubbles: true, button: 0, clientX: x, clientY: y}));

export default {
    'o Live mode ocupa a tela toda e cada região existe': async () => {
        await open();
        const v = $('liveView').getBoundingClientRect();
        assert(v.height >= innerHeight - $('tabs').offsetHeight - 2 && v.height <= innerHeight, 'altura = janela menos as abas: ' + v.height);
        for (const id of ['liveTop', 'livePanelL', 'livePreview', 'livePanelR', 'liveTimeline']) assert($(id).getBoundingClientRect().height > 24, id + ' visível');
        assert($('liveKb').getBoundingClientRect().width > 0, 'o teclado do preview aparece');
        equal(sizes(), DEFAULTS, 'tamanhos padrão');
    },
    'arrastar o divisor muda o tamanho do painel e o preview se refaz': async () => {
        await open();
        const main = $('liveMain').getBoundingClientRect();
        ptr('pointerdown', main.right - 400, 200, split('R'));
        ptr('pointermove', main.right - 520, 200);
        ptr('pointerup', main.right - 520, 200);
        equal(sizes().wR, 520, 'inspetor mais largo');
        equal($('liveView').style.getPropertyValue('--wR'), '520px', 'a variável de CSS acompanha');
        assert($('livePanelR').getBoundingClientRect().width > 515, 'o painel realmente cresceu');
        const v = $('liveView').getBoundingClientRect();
        ptr('pointerdown', 100, v.bottom - 300, split('B'));
        ptr('pointermove', 100, v.bottom - 380);
        ptr('pointerup', 100, v.bottom - 380);
        equal(sizes().hB, 375, 'timeline mais alta (descontando o divisor de 5px)');
    },
    'os tamanhos respeitam mínimo, máximo e nunca espremem o preview': async () => {
        await open();
        setSize('wL', 5); equal(sizes().wL, LIMITS.wL[0], 'mínimo');
        setSize('wR', 99999);
        const preview = $('livePreview').getBoundingClientRect().width;
        assert(preview >= 318, 'o preview mantém a largura mínima: ' + preview);
        setSize('hB', 99999);
        assert($('livePreview').getBoundingClientRect().height >= 170, 'e a altura: ' + $('livePreview').getBoundingClientRect().height);
    },
    'teclado nos divisores, duplo clique volta ao padrão e os tamanhos são lembrados': async () => {
        await open();
        split('L').dispatchEvent(new KeyboardEvent('keydown', {key: 'ArrowRight', bubbles: true}));
        equal(sizes().wL, DEFAULTS.wL + 16, 'seta aumenta');
        split('L').dispatchEvent(new KeyboardEvent('keydown', {key: 'ArrowLeft', shiftKey: true, bubbles: true}));
        equal(sizes().wL, DEFAULTS.wL + 16 - 64, 'Shift anda em passos maiores');
        assert(JSON.parse(localStorage.getItem(KEY)).wL === sizes().wL, 'gravado');
        split('L').dispatchEvent(new MouseEvent('dblclick', {bubbles: true}));
        equal(sizes().wL, DEFAULTS.wL, 'duplo clique volta ao padrão');
        setSize('wR', 480);
        await start();                                                          // "reabre" o app: lê o que foi gravado
        setView('live');
        equal(sizes().wR, 480, 'lembrado ao reabrir');
        equal(split('R').getAttribute('aria-valuenow'), '480', 'acessível: valor do divisor');
    },
    'abas do inspetor: Editar tem as ferramentas, Arquivo tem o texto; a escolha é lembrada': async () => {
        await open();
        assert($('edColor').offsetParent !== null && $('liveText').offsetParent === null, 'abre em Editar');
        setInspectorTab('file');
        assert($('liveText').offsetParent !== null && $('edColor').offsetParent === null, 'Arquivo mostra o texto');
        equal(JSON.parse(localStorage.getItem(KEY)).tab, 'file', 'lembrada');
        click(document.querySelector('[data-insp="edit"]'));
        assert($('edColor').offsetParent !== null, 'e volta');
    },
    'seções do inspetor recolhem pelo cabeçalho e o estado é lembrado': async () => {
        await open();
        const head = $('edGrad').firstElementChild;
        assert($('edGrad').hasAttribute('data-folded') && !$('edColor').hasAttribute('data-folded'), 'só o primeiro cartão começa aberto');
        click(head);
        assert(!$('edGrad').hasAttribute('data-folded') && $('edColor').hasAttribute('data-folded'), 'abrir um cartão recolhe o outro (acordeão)');
        click(head);
        assert($('edGrad').hasAttribute('data-folded'), 'recolheu');
        assert($('edGradBar').offsetParent === null, 'o conteúdo some');
        assert(head.offsetParent !== null, 'o cabeçalho fica');
        assert(JSON.parse(localStorage.getItem(KEY)).fold.edGrad === true, 'lembrado');
        click($('edGradDel').closest('div'));
        click(head);
        assert(!$('edGrad').hasAttribute('data-folded'), 'reabriu');
        click($('edColor').firstElementChild.querySelector('[data-caret]'));
        assert(!$('edColor').hasAttribute('data-folded') && $('edGrad').hasAttribute('data-folded'), 'o caret também abre');
        $('edColor').firstElementChild.querySelector('#edSelAll').click();
        assert(!$('edColor').hasAttribute('data-folded'), 'clicar num botão do cabeçalho não recolhe');
    },
};
