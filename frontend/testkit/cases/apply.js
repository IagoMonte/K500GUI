import {start, assert, equal, $, key, click, press, toast, until, sleep} from '../harness.js';

export default {
    'Aplicar manda o que está na tela sem salvar': async () => {
        const h = await start();
        click(document.querySelectorAll('#swatches .sw')[5]);
        $('apply').click();
        await until(() => toast().includes('Aplicado'), 'aplicar');
        equal(h.calls.Apply[0][0].profiles[0].led.color, '#0a84ff', 'tela');
        equal(h.calls.SaveProfile, undefined, 'sem salvar');
        assert(!$('apply').disabled, 'libera o botão');
    },
    'Aplicar e salvar salva primeiro e não aplica se o salvar falhar': async () => {
        const h = await start({api: {SaveProfile: () => Promise.reject('não deu')}});
        $('applySave').click();
        await sleep(40);
        equal(h.calls.Apply, undefined, 'nada foi para a flash');
    },
    'remap fora do layout atual é avisado': async () => {
        const h = await start();
        h.app.state.profiles[0].keyMap = {F1: 'key.A'};
        $('apply').click();
        await until(() => toast().includes('F1'), 'aviso');
        assert(toast().includes('Fora deste layout'), toast());
    },
    'recusa do Go aparece e o botão volta': async () => {
        await start({api: {Apply: () => Promise.reject('teclado não recebeu')}});
        $('apply').click();
        await until(() => toast().includes('Não aplicado'), 'erro');
        assert(!$('apply').disabled && !$('applySave').disabled, 'botões');
    },
    'Aplicar espera o live em voo antes de gravar': async () => {
        const order = [];
        let release;
        const h = await start({api: {LiveSend: () => new Promise((r) => (release = () => { order.push('send'); r(); })), Apply: () => { order.push('apply'); return '/d'; }}});
        click($('liveTab'));
        $('liveSend').click();
        await until(() => release, 'o envio começar');
        click(document.querySelector('#tabs .tab'));
        await sleep(0);   // a troca de aba ocupa o once() até o próximo tick
        $('apply').click();
        await sleep(40);
        equal(order, [], 'o Aplicar segura');
        release();
        await until(() => order.length === 2, 'os dois');
        equal(order, ['send', 'apply'], 'o live não começa depois da flash');
        assert(h.calls.Apply.length === 1, 'uma vez');
    },
    'Aplicar cancela o envio que ainda está calculando os quadros': async () => {
        const h = await start();
        h.app.svc.preparing = true;
        const before = h.app.renderers.exporter.resets;
        $('apply').click();
        await until(() => h.calls.Apply, 'aplicar');
        equal(h.app.renderers.exporter.resets, before + 1, 'não espera uma fórmula travada');
    },
    'Redefinir volta ao último salvo': async () => {
        const h = await start();
        const color = h.app.saved.profiles[0].led.color;
        click(key('Q'));
        press('keydown', 'KeyW');
        click(document.querySelectorAll('#swatches .sw')[5]);
        click($('reset'));
        equal([h.app.state.profiles[0].keyMap, h.app.state.profiles[0].led.color, h.app.sel], [{}, color, []], 'como no disco');
    },
    'Remover regra só aparece quando a regra existe': async () => {
        let installed = true;
        const h = await start({api: {UdevRuleInstalled: () => installed, RemoveUdevRule: () => { installed = false; }}});
        await until(() => !$('removeRule').classList.contains('hidden'), 'aparecer');
        $('removeRule').click();
        await until(() => toast().includes('Regra removida'), 'aviso de reconectar');
        assert($('removeRule').classList.contains('hidden'), 'some');
        equal(h.calls.RemoveUdevRule.length, 1, 'uma vez');
    },
};
