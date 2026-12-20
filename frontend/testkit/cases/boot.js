import {start, assert, equal, $, key} from '../harness.js';

export default {
    'retoma aba, rascunho e texto do live da sessão salva': async () => {
        const fx = window.__fixtures.initial;
        const draft = structuredClone(fx.profiles[2]);
        draft.led.color = '#ff3b30';
        const h = await start({session: {tab: 'Perfil 1', draft, liveText: 'isto não é json', liveFile: 'x.k5live', liveName: 'x'}});
        equal(h.app.state.profiles[h.app.cur].name, 'Trabalho', 'o rascunho não salvo é o perfil aberto');
        assert($('dirty').textContent !== '', 'e continua marcado como não salvo');
        equal(h.app.saved.profiles[2].led.color, fx.profiles[2].led.color, 'o que está em disco não muda');
        equal($('liveText').value, 'isto não é json', 'o texto quebrado volta ao campo');
        equal(h.app.live.mode.name, 'Exemplo', 'e o preview fica no exemplo');
        equal(h.app.store.opened, {file: 'x.k5live', name: 'x'}, 'salvar continua indo para o mesmo arquivo');
    },
    'carregamento que falha não grava nada no disco': async () => {
        const h = await start({api: {LoadSession: () => Promise.reject('disco quebrado')}});
        $('apply').click();
        $('save').click();
        $('newMacro').click();
        equal([h.calls.SaveSession, h.calls.SaveProfile, h.calls.Apply], [undefined, undefined, undefined], 'a tela de exemplo não vai para o disco nem para a flash');
        assert(key('Q'), 'mas a tela abre');
    },
    'monta o seletor de modo só com o que o Go oferece': async () => {
        await start();
        equal([...$('ledMode').options].map((o) => o.value), window.__fixtures.modes.map((m) => m.key), 'modos');
    },
};
