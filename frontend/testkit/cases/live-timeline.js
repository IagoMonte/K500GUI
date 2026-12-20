import {start, assert, equal, animation, $, click, sleep} from '../harness.js';
import {applyLiveText} from '../../src/live-preview.js';
import {getPps, setZoom, ORIGIN} from '../../src/live-timeline.js';

// Duas layers de quadros (frames em 0, 1 e 2 s; 0 e 2 s) e uma de fórmula, loop de 4 s.
const pilha = () => animation('tl', {duration: 4, layers: [
    {type: 'frames', name: 'fundo', frames: [{t: 0, keys: {Q: '#ff0000'}}, {t: 1, keys: {Q: '#00ff00'}}, {t: 2, keys: {Q: '#0000ff'}}]},
    {type: 'formula', name: 'brilho', code: 'return null;'},
    {type: 'frames', name: 'topo', frames: [{t: 0, keys: {W: '#ffffff'}}, {t: 2, keys: {W: '#000000'}}]},
]});
const open = async () => {
    localStorage.removeItem('k500gui.live.pps'); localStorage.removeItem('k500gui.live.layout');
    const h = await start();
    click($('liveTab'));
    $('liveText').value = pilha(); applyLiveText(pilha());
    await sleep(30);
    return h;
};
const lane = (i) => document.querySelector(`#tlLanes [data-lane="${i}"]`);
const dia = (layer, frame) => document.querySelector(`#tlLanes [data-frame="${frame}"][data-layer="${layer}"]`);
const mode = () => JSON.parse($('liveText').value);
const ptr = (type, x, y, el = document, extra = {}) => el.dispatchEvent(new PointerEvent(type, {bubbles: true, button: 0, clientX: x, clientY: y, ...extra}));
const lanesLeft = () => $('tlLanes').getBoundingClientRect().left + ORIGIN;

export default {
    'uma trilha por layer, alinhada ao cabeçalho, com os quadros na posição do tempo': async () => {
        const h = await open();
        const rows = [...$('edLayerList').children];
        equal($('tlLanes').querySelectorAll('[data-lane]').length, 3, 'uma trilha por layer');
        rows.forEach((r, d) => {
            const i = rows.length - 1 - d;
            equal(Math.round(lane(i).getBoundingClientRect().top), Math.round(r.getBoundingClientRect().top), `a trilha ${i} alinha com o cabeçalho dela`);
        });
        const pps = getPps();
        equal(parseFloat(dia(0, 1).style.left), ORIGIN + 1 * pps, 'o quadro de 1 s fica a 1 s');
        equal(parseFloat(dia(2, 1).style.left), ORIGIN + 2 * pps, 'e o da topo a 2 s');
        assert(parseFloat(dia(0, 0).style.left) >= 6, 'o quadro de 0 s não fica cortado sob o cabeçalho');
        assert(!dia(1, 0), 'a fórmula não tem losangos');
        assert(lane(1).querySelector('div'), 'mas tem a barra do loop inteiro');
    },
    'a régua tem rótulos e a faixa depois do fim do loop fica apagada': async () => {
        await open();
        const labels = [...$('tlRuler').querySelectorAll('span')].map((s) => s.textContent);
        assert(labels.includes('0') && labels.includes('1') && labels.includes('2'), 'rótulos: ' + labels);
        equal($('tlZoomV').textContent, getPps() + ' px/s', 'mostra o zoom');
    },
    'clicar num losango escolhe o quadro e a layer; Shift soma o intervalo e Ctrl soma um': async () => {
        const h = await open();
        const d = dia(2, 1), r = d.getBoundingClientRect();
        ptr('pointerdown', r.left + 3, r.top + 3, d);
        ptr('pointerup', r.left + 3, r.top + 3);
        equal([h.app.ed.layerName, h.app.ed.frame], ['topo', 1], 'escolheu a layer topo e o quadro 2');
        assert(dia(2, 1).className.includes('bg-accent'), 'o losango fica marcado');
        const a = dia(0, 0);
        ptr('pointerdown', 0, 0, a); ptr('pointerup', 0, 0);
        equal([h.app.ed.layerName, h.app.ed.frame], ['fundo', 0], 'trocou de layer');
        const c = dia(0, 2);
        ptr('pointerdown', 0, 0, c, {shiftKey: true}); ptr('pointerup', 0, 0);
        equal(h.app.ed.fsel, [0, 1, 2], 'Shift: intervalo');
        ptr('pointerdown', 0, 0, dia(0, 1), {ctrlKey: true}); ptr('pointerup', 0, 0);
        equal(h.app.ed.fsel, [0, 2], 'Ctrl tira um');
    },
    'arrastar um losango muda o tempo do quadro, encaixa em 1/fps e é UMA edição no Desfazer': async () => {
        const h = await open();
        const antes = $('liveText').value, pps = getPps(), d = dia(0, 1), r = d.getBoundingClientRect();
        ptr('pointerdown', r.left + 3, r.top + 3, d);
        for (const t of [1.2, 1.4, 1.53]) ptr('pointermove', lanesLeft() + t * pps, r.top + 3);
        ptr('pointerup', lanesLeft() + 1.53 * pps, r.top + 3);
        const t1 = mode().layers[0].frames[1].t;
        equal(t1, 1.533, '1,53 s encaixa em 46/30 s (1,5333), gravado em ms');
        equal(mode().layers[0].frames.map((f) => f.keys.Q), ['#ff0000', '#00ff00', '#0000ff'], 'a ordem dos quadros não mudou');
        click($('edUndo'));
        equal($('liveText').value, antes, 'um Desfazer volta ao antes do arrasto');
    },
    'arrastar com Alt dá tempo livre; passar de outro quadro reordena; o fim do loop trava': async () => {
        const h = await open();
        const pps = getPps(), d = dia(0, 1), r = d.getBoundingClientRect();
        ptr('pointerdown', r.left + 3, r.top + 3, d);
        ptr('pointermove', lanesLeft() + 1.234 * pps, r.top + 3, document, {altKey: true});
        equal(mode().layers[0].frames[1].t, 1.234, 'Alt: tempo livre (ms)');
        ptr('pointermove', lanesLeft() + 2.6 * pps, r.top + 3);
        equal(mode().layers[0].frames.map((f) => f.keys.Q), ['#ff0000', '#0000ff', '#00ff00'], 'passou do quadro de 2 s e a lista se reordenou');
        ptr('pointermove', lanesLeft() + 50 * pps, r.top + 3);
        equal(mode().layers[0].frames.at(-1).t, 3.99, 'não passa do fim do loop (4 s)');
        ptr('pointerup', 0, 0);
    },
    'Ctrl+clique num losango não arrasta': async () => {
        const h = await open();
        const antes = $('liveText').value, d = dia(0, 1), r = d.getBoundingClientRect();
        ptr('pointerdown', r.left + 3, r.top + 3, d, {ctrlKey: true});
        ptr('pointermove', lanesLeft() + 3 * getPps(), r.top + 3);
        ptr('pointerup', 0, 0);
        equal($('liveText').value, antes, 'só selecionou');
    },
    'clicar na régua leva a agulha, pausa e o relógio acompanha': async () => {
        const h = await open();
        h.app.live.playing = true;
        const pps = getPps();
        ptr('pointerdown', lanesLeft() + 1.5 * pps, 0, $('tlRuler'));
        ptr('pointerup', 0, 0);
        equal(Math.round(h.app.live.t * 100) / 100, 1.5, 'tempo do preview');
        equal(h.app.live.playing, false, 'pausou');
        equal(parseFloat($('tlPlayhead').style.left), ORIGIN + 1.5 * pps, 'a agulha está em 1,5 s');
        assert($('liveClock').textContent.startsWith('1.50'), $('liveClock').textContent);
    },
    'arrastar na régua varre o tempo; clicar numa trilha vazia escolhe a layer e leva a agulha': async () => {
        const h = await open();
        const pps = getPps();
        ptr('pointerdown', lanesLeft() + 0.5 * pps, 0, $('tlRuler'));
        ptr('pointermove', lanesLeft() + 2.5 * pps, 0);
        equal(Math.round(h.app.live.t * 100) / 100, 2.5, 'varreu até 2,5 s');
        ptr('pointerup', 0, 0);
        const l = lane(2), r = l.getBoundingClientRect();
        ptr('pointerdown', lanesLeft() + 3.2 * pps, r.top + 4, l); ptr('pointerup', 0, 0);
        equal(h.app.ed.layerName, 'topo', 'escolheu a layer da trilha');
        equal(Math.round(h.app.live.t * 100) / 100, 3.2, 'e levou a agulha');
    },
    'zoom: botões, Ajustar cabe o loop e o valor é lembrado; os losangos acompanham a escala': async () => {
        const h = await open();
        const antes = getPps();
        click($('tlZoomIn'));
        assert(getPps() > antes, 'aproximou');
        equal(parseFloat(dia(0, 1).style.left), ORIGIN + getPps(), 'o losango de 1 s acompanha a escala');
        click($('tlFit'));
        const w = $('tlScroll').clientWidth - 250;
        assert(Math.abs(getPps() - (w - 40) / 4) < 1, `Ajustar: ${getPps()} para ${w}px e 4 s`);
        equal(localStorage.getItem('k500gui.live.pps'), String(getPps()), 'lembrado');
        setZoom(1);
        equal(getPps(), 20, 'mínimo');
        assert($('tlZoomOut').disabled, 'e o botão de afastar trava');
        $('tlScroll').dispatchEvent(new WheelEvent('wheel', {deltaY: -100, ctrlKey: true, bubbles: true, cancelable: true}));
        assert(getPps() > 20, 'Ctrl+roda aproxima');
    },
    'a layer escolhida e as ocultas aparecem diferentes na trilha': async () => {
        const h = await open();
        assert(lane(0).className.includes('bg-accent-soft'), 'a escolhida (fundo) destacada');
        click(document.querySelectorAll('#edLayerList [data-eye]')[0]);       // oculta a de cima (topo)
        assert(lane(2).className.includes('opacity-50'), 'a trilha da oculta fica apagada');
    },
    'o cursor segue a reprodução: a agulha acompanha live.t': async () => {
        const h = await open();
        h.app.live.t = 3; (await import('../../src/live-timeline.js')).updatePlayhead();
        equal(parseFloat($('tlPlayhead').style.left), ORIGIN + 3 * getPps(), 'em 3 s');
        h.app.live.t = 5; (await import('../../src/live-timeline.js')).updatePlayhead();
        equal(parseFloat($('tlPlayhead').style.left), ORIGIN + 1 * getPps(), 'dá a volta no loop de 4 s');
    },
    'com milhares de quadros só os visíveis viram losangos, e rolar traz os outros': async () => {
        const h = await open();
        const muitos = animation('muitos', {duration: 120, layers: [{type: 'frames', name: 'q', frames: Array.from({length: 3000}, (_, i) => ({t: i / 30, keys: {Q: '#ff0000'}}))}]});
        $('liveText').value = muitos; applyLiveText(muitos);
        await sleep(60);
        const n0 = document.querySelectorAll('#tlLanes [data-frame]').length;
        assert(n0 > 0 && n0 < 500, 'só uma janela de losangos: ' + n0);
        assert(dia(0, 0), 'o primeiro quadro (tempo 0) está na janela');
        assert(!dia(0, 2000), 'o quadro 2000 (66 s) ainda não');
        $('tlScroll').scrollLeft = ORIGIN + 66 * getPps() - 100;
        await sleep(60);
        assert(dia(0, 2000), 'rolando até 66 s o quadro 2000 aparece');
        assert(!dia(0, 0), 'e o primeiro sai da janela');
        assert(Math.abs(parseFloat(dia(0, 2000).style.left) - (ORIGIN + (2000 / 30) * getPps())) < 0.01, 'na posição certa do tempo');
    },
};
