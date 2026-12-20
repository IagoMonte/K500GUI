import {start, assert, equal, $, key, click} from '../harness.js';

const led = (h) => h.app.state.profiles[0].led;
const set = (id, value, ev) => { $(id).value = value; $(id).dispatchEvent(new Event(ev)); };

export default {
    'sem seleção a cor é do teclado todo; com seleção, só das teclas': async () => {
        const h = await start();
        click(document.querySelectorAll('#swatches .sw')[5]);
        equal(led(h).color, '#0a84ff', 'global');
        click(key('Q'));
        click(document.querySelectorAll('#swatches .sw')[0]);
        equal([led(h).color, led(h).keys], ['#0a84ff', {Q: '#ff3b30'}], 'só a Q');
        click(document.body);
        assert($('resetOwn').textContent.includes('(1)'), $('resetOwn').textContent);
        click($('resetOwn'));
        equal(led(h).keys, {}, 'limpou');
    },
    'arrastar o seletor livre pinta sem destruir o próprio seletor': async () => {
        const h = await start();
        const picker = $('swatches').querySelector('input');
        picker.value = '#123456';
        picker.dispatchEvent(new Event('input'));
        equal(led(h).color, '#123456', 'cor');
        assert(picker.isConnected, 'redesenhar no meio do arraste fecharia o seletor nativo');
        equal(h.calls.SaveSession.at(-1)[1].draft.led.color, '#123456', 'e a sessão acompanha');
    },
    'efeito nativo desliga a escolha de cor e grava brilho e velocidade': async () => {
        const h = await start();
        set('ledMode', 'wave', 'change');
        set('bri', '1', 'input');
        set('spd', '4', 'input');
        equal([led(h).mode, led(h).bri, led(h).spd], ['wave', 1, 4], 'estado');
        equal([$('briV').textContent, $('spdV').textContent], ['1/4', '4/4'], 'rótulos');
        equal($('swatches').style.pointerEvents, 'none', 'o efeito usa as próprias cores');
    },
};
