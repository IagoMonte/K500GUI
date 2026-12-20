import {start, assert, equal, $, click, key, press, toast, until, sleep, answer} from '../harness.js';

const items = () => [...document.querySelectorAll('#macroList .macro')];
const act = (a) => document.querySelector(`#macroDetail [data-act=${a}]`);

export default {
    'excluir desloca os vínculos e regrava só os perfis afetados': async () => {
        const h = await start();
        click(act('del'));
        await until(() => h.app.state.macros.length === 2, 'excluir');
        equal(h.app.state.profiles[1].binds, {Q: 0}, 'F5 (macro excluída) sai; Q segue a mesma macro no novo índice');
        equal(h.calls.SaveProfile.map((c) => c[1].name), ['Jogos'], 'só o que mudou');
        equal(h.app.saved.macros.length, 2, 'disco');
    },
    'falha ao regravar um perfil mantém a macro': async () => {
        const h = await start({api: {SaveProfile: () => Promise.reject('sem espaço')}});
        click(act('del'));
        await sleep(40);
        equal(h.app.state.macros.length, 3, 'a lista não fica desencontrada dos vínculos em disco');
        assert(toast().includes('não excluída'), toast());
    },
    'nome de macro é texto, não HTML': async () => {
        const macros = [{name: '<img src=x onerror=alert(1)>', cycles: 1, steps: [{key: '<b>', wait: 0}]}];
        await start({session: {macros}});
        assert(!$('macroList').querySelector('img') && !$('macroDetail').querySelector('img, b'), 'virou elemento');
        equal(items()[0].querySelector('span').textContent, macros[0].name, 'mostra o nome literal');
    },
    'desvincular tira só a macro escolhida do perfil aberto': async () => {
        const h = await start({session: {tab: 'Jogos'}});
        click(act('unbind'));
        equal(h.app.state.profiles[1].binds, {Q: 1}, 'sobrou o vínculo da outra');
        assert(!act('unbind'), 'o botão some');
    },
    'macro nova entra na lista e fica selecionada': async () => {
        const h = await start();
        click($('newMacro'));
        equal(items().length, 4, 'lista');
        equal(h.app.selMacro, 3, 'selecionada');
        equal(h.app.saved.macros.length, 4, 'não conta como mudança de perfil');
        equal($('dirty').textContent, '', 'sem pendência');
    },
    'Nova macro abre o editor na hora; cancelar vazia não deixa macro fantasma': async () => {
        const h = await start();
        click($('newMacro'));
        assert($('macroModal').classList.contains('flex'), 'criar leva direto à edição: achar o "Editar" depois é o que o usuário não faz');
        equal($('mmName').value, 'Nova macro 4', 'com o nome pronto para trocar');
        click($('mmCancel'));
        await until(() => !$('macroModal').classList.contains('flex'), 'fechar');
        equal([h.app.state.macros.length, h.app.saved.macros.length, items().length], [3, 3, 3], 'a vazia abandonada some');
    },
    'macro nova nasce vazia, com 1 ciclo, e o limite é 8': async () => {
        const h = await start();
        click($('newMacro'));
        equal(h.app.state.macros[3], {name: 'Nova macro 4', cycles: 1, steps: []}, 'vazia');
        for (let i = 0; i < 5; i++) click($('newMacro'));
        equal(h.app.state.macros.length, 8, 'para no limite do teclado');
        assert(toast().includes('só 8 macros'), toast());
    },
    'Editar abre o editor com os passos; Salvar grava e regrava os perfis que usam a macro': async () => {
        const h = await start();
        click(act('edit'));
        assert($('macroModal').classList.contains('flex'), 'modal aberto');
        equal($('mmName').value, 'Copiar + Colar', 'nome');
        equal($('mmSteps').querySelectorAll('[data-i]').length, 8, 'passos');
        $('mmKey').value = 'key.Z'; click($('mmTap'));
        equal($('mmSteps').querySelectorAll('[data-i]').length, 10, 'tocar = apertar + soltar');
        $('mmName').value = 'Outro nome'; $('mmName').dispatchEvent(new Event('input'));
        await sleep(20);
        click($('mmSave'));
        await until(() => !$('macroModal').classList.contains('flex'), 'fechar');
        equal(h.app.state.macros[0].name, 'Outro nome', 'tela');
        equal(h.app.saved.macros[0].steps.length, 10, 'salvo');
        equal(h.calls.SaveProfile.map((c) => c[1].name), ['Jogos'], 'só o perfil que usa a macro 0');
        assert(toast().includes('Aplique o perfil'), toast());
    },
    'a gravação cria passos com a espera, ignora repeat e solta o que ficou apertado': async () => {
        const h = await start();
        click(act('rec'));
        await until(() => $('mmRec').textContent.includes('Parar'), 'gravando');
        press('keydown', 'KeyA'); await sleep(80);
        press('keydown', 'KeyA', {repeat: true});
        press('keyup', 'KeyA'); await sleep(30);
        press('keydown', 'ShiftLeft');
        press('keydown', 'Escape', {key: 'Escape'});
        assert($('macroModal').classList.contains('flex'), 'Esc gravado, não fecha o editor');
        click($('mmRec'));
        const steps = [...$('mmSteps').querySelectorAll('[data-i]')].map((r) => r.querySelector('span:nth-child(2)').textContent);
        equal(steps, ['A ↓', 'A ↑', 'LShift ↓', 'Esc ↓', 'Esc ↑', 'LShift ↑'], 'passos (o Esc solto sozinho ao parar, na ordem inversa)');
    },
    'a tecla gravada não chega ao remap': async () => {
        const h = await start();
        click(key('Q'));
        click(act('rec'));
        await until(() => $('mmRec').textContent.includes('Parar'), 'gravando');
        press('keydown', 'KeyW'); press('keyup', 'KeyW');
        click($('mmRec'));
        equal(h.app.state.profiles[0].keyMap, {}, 'Q continua Q');
        click($('mmCancel'));
        await answer('Descartar');
    },
    'tecla que não pode ser passo (mídia) é ignorada com aviso': async () => {
        const h = await start();
        click(act('rec'));
        await until(() => $('mmRec').textContent.includes('Parar'), 'gravando');
        press('keydown', 'AudioVolumeUp'); press('keyup', 'AudioVolumeUp');
        click($('mmRec'));
        equal($('mmSteps').querySelectorAll('[data-i]').length, 0, 'nada gravado');
    },
    'cancelar com alterações pergunta e Descartar não muda a macro': async () => {
        const h = await start();
        click(act('edit'));
        click($('mmClear'));
        click($('mmCancel'));
        await answer('Continuar editando');
        assert($('macroModal').classList.contains('flex'), 'continua aberto');
        click($('mmCancel'));
        await answer('Descartar');
        assert(!$('macroModal').classList.contains('flex'), 'fechou');
        equal(h.app.state.macros[0].steps.length, 8, 'intacta');
        equal(h.calls.SaveProfile, undefined, 'nada gravado');
    },
    'Gravar dentro do editor pergunta antes de apagar os passos': async () => {
        const h = await start();
        click(act('edit'));
        click($('mmRec'));
        await answer('Cancelar');
        equal($('mmSteps').querySelectorAll('[data-i]').length, 8, 'passos intactos');
        assert($('mmRec').textContent.includes('Gravar'), 'não começou a gravar');
        click($('mmRec'));
        await answer('Gravar por cima');
        await until(() => $('mmRec').textContent.includes('Parar'), 'gravando');
        equal($('mmSteps').querySelectorAll('[data-i]').length, 0, 'lista limpa para a gravação');
        click($('mmRec'));
    },
    'cancelar sem alterações fecha direto': async () => {
        await start();
        click(act('edit'));
        click($('mmCancel'));
        await until(() => !$('macroModal').classList.contains('flex'), 'fechou');
    },
    'erro do Go desabilita Salvar e mostra o motivo': async () => {
        const h = await start({api: {CheckMacro: () => ({bytes: 130, max: 124, error: 'macro ocupa 130 bytes, o slot guarda 124'})}});
        click(act('edit'));
        await until(() => !$('mmError').classList.contains('hidden'), 'erro');
        assert($('mmError').textContent.includes('130 bytes'), $('mmError').textContent);
        assert($('mmSave').disabled, 'Salvar desabilitado');
        click($('mmSave'));
        equal(h.calls.SaveProfile, undefined, 'nada gravado');
    },
    'nome vazio não salva': async () => {
        await start();
        click(act('edit'));
        $('mmName').value = '   '; $('mmName').dispatchEvent(new Event('input'));
        await until(() => $('mmSave').disabled, 'desabilitar');
        assert($('mmError').textContent.includes('nome'), $('mmError').textContent);
    },
    'falha ao regravar o perfil mantém a macro como estava': async () => {
        const h = await start({api: {SaveProfile: () => Promise.reject('disco cheio')}});
        click(act('edit'));
        click($('mmClear'));
        $('mmKey').value = 'key.Z'; click($('mmTap'));
        await sleep(20);
        click($('mmSave'));
        await until(() => toast().includes('não salva'), 'aviso');
        equal(h.app.state.macros[0].steps.length, 8, 'tela intacta');
        equal(h.app.saved.macros[0].steps.length, 8, 'disco intacto');
        assert($('macroModal').classList.contains('flex'), 'o editor segue aberto para tentar de novo');
    },
    'vincular pelo popover da tecla; restaurar padrão desvincula': async () => {
        const h = await start();
        click(key('E'));
        const sel = () => $('bindSel');
        sel().value = 'm1'; sel().dispatchEvent(new Event('change'));
        equal(h.app.state.profiles[0].binds, {E: 1}, 'vinculou à macro 1');
        assert(key('E').className.includes("content-['M']"), 'marca M na tecla');
        equal(sel().selectedOptions[0].textContent, 'Macro: Combo Q-W-E', 'select mostra a macro');
        sel().value = ''; sel().dispatchEvent(new Event('change'));
        equal(h.app.state.profiles[0].binds, {}, 'desvinculou');
    },
    'macro vazia aparece desabilitada no popover': async () => {
        const h = await start();
        click($('newMacro'));
        click(key('E'));
        const opt = [...$('bindSel').options].find((o) => o.textContent.includes('(vazia)'));
        assert(opt && opt.disabled, 'vazia não pode ser vinculada');
    },
    'remapear uma tecla vinculada tira o vínculo': async () => {
        const h = await start({session: {tab: 'Jogos'}});
        click(key('Q'));
        press('keydown', 'KeyW');
        equal([h.app.state.profiles[1].binds.Q, h.app.state.profiles[1].keyMap.Q], [undefined, 'key.W'], 'uma coisa só por tecla');
    },
};
