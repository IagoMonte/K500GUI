import {start, equal, $, key, click, press} from '../harness.js';
import {ask} from '../../src/modal.js';

const map = (h) => h.app.state.profiles[0].keyMap;

export default {
    'com uma tecla selecionada, apertar outra remapeia; com duas, não': async () => {
        const h = await start();
        click(key('Q'));
        press('keydown', 'KeyW');
        equal(map(h), {Q: 'key.W'}, 'Q vira W');
        click(key('E'));
        click(key('R'), {ctrlKey: true});
        press('keydown', 'KeyT');
        equal(map(h), {Q: 'key.W'}, 'seleção múltipla não remapeia');
    },
    'navegar com o foco numa tecla (Enter, Espaço, setas) seleciona e nunca remapeia': async () => {
        const h = await start();
        click(key('Q'));
        const fire = (code) => key('Q').dispatchEvent(new KeyboardEvent('keydown', {bubbles: true, cancelable: true, code, key: code}));
        for (const c of ['Enter', 'Space', 'ArrowRight', 'Tab']) fire(c);
        equal(map(h), {}, 'o teclado só navega: remapear sozinho mudaria o perfil sem o usuário pedir');
        fire('KeyW');
        equal(map(h), {Q: 'key.W'}, 'uma tecla comum com o foco na tecla continua remapeando');
    },
    'Esc limpa a seleção em vez de virar remap': async () => {
        const h = await start();
        click(key('Q'));
        press('keydown', 'Escape', {key: 'Escape'});
        equal([h.app.sel, map(h)], [[], {}], 'só desseleciona');
    },
    'modificador só vale ao soltar e se nada foi clicado enquanto apertado': async () => {
        const h = await start();
        click(key('Q'));
        press('keydown', 'ShiftLeft');
        equal(map(h), {}, 'ainda não');
        press('keyup', 'ShiftLeft');
        equal(map(h), {Q: window.__fixtures.codes.ShiftLeft}, 'ao soltar');
        press('keydown', 'ControlLeft');
        click(key('W'), {ctrlKey: true});
        press('keyup', 'ControlLeft');
        equal(Object.keys(map(h)), ['Q'], 'Ctrl+clique seleciona, não remapeia');
    },
    'trocar de janela com o modificador apertado não remapeia': async () => {
        const h = await start();
        click(key('Q'));
        press('keydown', 'MetaLeft');
        window.dispatchEvent(new Event('blur'));
        press('keyup', 'MetaLeft');
        equal(map(h), {}, 'nada');
    },
    'campo de texto e modal aberto não remapeiam; clique no vazio desseleciona': async () => {
        const h = await start();
        click(key('Q'));
        $('liveText').dispatchEvent(new KeyboardEvent('keydown', {bubbles: true, code: 'KeyW', key: 'w'}));
        ask('t', 'm', ['Cancelar']);
        await new Promise((r) => setTimeout(r, 20));
        press('keydown', 'KeyW');
        equal(map(h), {}, 'nada');
        click(document.body);
        equal(h.app.sel, [], 'clique fora');
    },
};
