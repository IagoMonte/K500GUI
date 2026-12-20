import {start, assert, equal, $} from '../harness.js';
import {anim, paintFrame, addPress} from '../../src/anim.js';

const mode = (m) => { $('ledMode').value = m; $('ledMode').dispatchEvent(new Event('change')); };
const glows = () => new Set([...document.querySelectorAll('#kb .key')].map((k) => k.style.getPropertyValue('--glow')));

export default {
    'com movimento reduzido o efeito não anima': async () => {
        await start();
        mode('wave');
        equal(anim.raf, 0, 'o teste roda com prefers-reduced-motion');
    },
    'um quadro do efeito pinta as teclas com cores diferentes': async () => {
        await start();
        mode('wave');
        paintFrame(1);
        assert(glows().size > 3, 'onda: ' + glows().size);
    },
    'efeito reativo sem ninguém tocando toca sozinho; tecla desconhecida é ignorada': async () => {
        await start();
        mode('reactive');
        addPress('nao-existe', 1);
        equal(anim.presses.length, 0, 'ignora');
        paintFrame(100);
        equal(anim.presses.length, 1, 'aperta uma tecla para o efeito aparecer');
        for (let i = 0; i < 80; i++) addPress('Q', 101);
        assert(anim.presses.length <= 25, 'a fila não cresce sem limite: ' + anim.presses.length);
    },
};
