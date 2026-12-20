import {start, equal, $, click} from '../harness.js';
import {isCompact} from '../../src/compact.js';

const root = document.documentElement;
const pressed = (attr) => [...document.querySelectorAll(`[${attr}]`)].filter((b) => b.getAttribute('aria-pressed') === 'true').map((b) => b.getAttribute(attr));

export default {
    'janela pequena troca rolagem por abas: uma seção por vez, e a escolha fica marcada': async () => {
        await start();
        equal(root.dataset.compact !== undefined, isCompact(), 'o atributo acompanha o tamanho da janela (≤1100px ou <640px)');
        equal([root.dataset.ptab, pressed('data-ptab-btn')], ['keyboard', ['keyboard']], 'perfil abre no Teclado');
        click(document.querySelector('[data-ptab-btn=macros]'));
        equal([root.dataset.ptab, pressed('data-ptab-btn')], ['macros', ['macros']], 'Macros');
        click(document.querySelector('[data-ptab-btn=luz]'));
        equal(root.dataset.ptab, 'luz', 'Luz');
        equal([root.dataset.ltab, pressed('data-ltab-btn')], ['preview', ['preview']], 'Live abre no Preview');
        click(document.querySelector('[data-ltab-btn=timeline]'));
        equal([root.dataset.ltab, pressed('data-ltab-btn')], ['timeline', ['timeline']], 'Timeline');
    },
    'o detalhe da macro não repete os passos (eles se veem no editor): sem caixa que rola dentro da lateral': async () => {
        await start();
        equal($('macroDetail').querySelector('.overflow-auto'), null, 'sem rolagem aninhada');
        equal($('macroDetail').textContent.includes('8 passos'), true, 'só o resumo');
    },
};
