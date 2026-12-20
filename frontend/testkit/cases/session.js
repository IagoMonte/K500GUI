import {start, equal, assert, $, key, click, toast, until} from '../harness.js';
import {persist} from '../../src/session.js';

export default {
    'grava a cada mudança, com o rascunho, e não repete o que não mudou': async () => {
        const h = await start();
        const n = h.calls.SaveSession.length;
        persist(); persist();
        equal(h.calls.SaveSession.length, n, 'nada mudou');
        click(document.querySelectorAll('#swatches .sw')[5]);
        const [seq, s] = h.calls.SaveSession.at(-1);
        equal([s.draft.name, s.draft.led.color], ['Perfil 1', '#0a84ff'], 'rascunho');
        assert(seq > h.calls.SaveSession[0][0], 'a sequência cresce: uma foto atrasada não sobrescreve a nova');
    },
    'falha ao gravar avisa e tenta de novo na próxima': async () => {
        let fail = true;
        const h = await start({api: {SaveSession: () => (fail ? Promise.reject('sem disco') : undefined)}});
        await until(() => toast().includes('sem disco'), 'aviso');
        fail = false;
        const n = h.calls.SaveSession.length;
        persist();
        equal(h.calls.SaveSession.length, n + 1, 'a mesma foto é reenviada');
    },
    'boot sem sessão nunca grava': async () => {
        const h = await start({session: null});
        click(key('Q'));
        $('liveText').dispatchEvent(new Event('input'));
        equal(h.calls.SaveSession, undefined, 'nada foi lido, nada se grava');
    },
};
