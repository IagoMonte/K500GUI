import {start, assert, equal, $, answer, modalTitle, until, sleep} from '../harness.js';
import {ask, modalIsOpen} from '../../src/modal.js';
import {toast, revealInStrip} from '../../src/ui.js';

export default {
    'perguntas esperam a vez: uma não atropela a outra': async () => {
        await start();
        const a = ask('primeira', 'm', ['Sim', 'Cancelar']), b = ask('segunda', 'm', ['Sim', 'Cancelar']);
        await until(() => modalTitle() === 'primeira', 'a primeira abrir');
        await answer('Sim');
        await until(() => modalTitle() === 'segunda', 'a segunda abrir depois');
        await answer('Cancelar');
        equal([await a, await b], ['Sim', 'Cancelar'], 'cada uma recebe a própria resposta');
        assert(!modalIsOpen(), 'fechado');
    },
    'Esc e clique fora cancelam; foco nasce no Cancelar e a tela fica inerte': async () => {
        await start();
        for (const dismiss of [() => document.dispatchEvent(new KeyboardEvent('keydown', {key: 'Escape'})), () => $('permModal').click()]) {
            const p = ask('t', 'm', ['Instalar', 'Cancelar']);
            await until(() => modalIsOpen(), 'abrir');
            equal(document.activeElement.textContent, 'Cancelar', 'Enter nunca altera o sistema');
            assert(document.body.firstElementChild.inert, 'não dá para clicar atrás');
            dismiss();
            equal(await p, 'Cancelar', 'resposta');
            assert(!document.body.firstElementChild.inert, 'liberou');
        }
    },
    'pedido de permissão do Go vai e volta pelo modal': async () => {
        const h = await start();
        h.events['permission:ask']({title: 'Permissão', message: 'x', rule: 'SUBSYSTEM', buttons: ['Só desta vez', 'Cancelar']});
        await until(() => modalTitle() === 'Permissão', 'abrir');
        equal($('permRule').textContent, 'SUBSYSTEM', 'mostra a regra exata antes da senha');
        await answer('Só desta vez');
        equal(h.calls.AnswerPermission, [['Só desta vez']], 'o Go recebeu');
    },
    'toast some sozinho e o novo reinicia o tempo': async () => {
        await start();
        toast('um', 60);
        await sleep(40);
        toast('dois', 60);
        await sleep(40);
        assert(!$('toast').classList.contains('translate-y-20'), 'o primeiro temporizador não esconde o segundo');
        await until(() => $('toast').classList.contains('translate-y-20'), 'sumir');
    },
    'revealInStrip rola só a faixa': async () => {
        const strip = document.createElement('div');
        strip.style.cssText = 'display:flex;overflow-x:auto;width:100px';
        strip.innerHTML = '<div style="flex:0 0 80px">a</div><div style="flex:0 0 80px">b</div><div style="flex:0 0 80px">c</div>';
        document.body.append(strip);
        revealInStrip(strip, strip.children[2]);
        equal(strip.scrollLeft, 140, 'mostra o último');
        revealInStrip(strip, strip.children[0]);
        equal(strip.scrollLeft, 0, 'volta ao primeiro');
        revealInStrip(strip, undefined);
    },
};
