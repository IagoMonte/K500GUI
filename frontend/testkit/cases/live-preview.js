import {start, assert, equal, animation, $, key, click, mouse, until, sleep, toast, answer} from '../harness.js';
import {setView, applyLiveText, flushText} from '../../src/live-preview.js';

const type = (t) => { $('liveText').value = t; $('liveText').dispatchEvent(new Event('input')); };

export default {
    'a aba troca a tela e desenha o teclado do formato': async () => {
        const h = await start();
        click($('liveTab'));
        equal([$('profileView').style.display, $('ledBar').style.display, $('liveView').style.display], ['none', 'none', 'flex'], 'telas');
        assert(key('Q', 'liveKb'), 'teclado do live');
        equal(h.app.live.playing, false, 'movimento reduzido: abre pausado');
        setView('profile');
        equal($('liveView').style.display, 'none', 'volta');
    },
    'arquivo quebrado mostra o erro e mantém o último válido': async () => {
        const h = await start();
        setView('live');
        applyLiveText(animation('boa'));
        applyLiveText('{ quebrado');
        equal(h.app.live.mode.name, 'boa', 'último válido');
        assert($('liveStatus').textContent.includes('inválido'), $('liveStatus').textContent);
        equal($('liveErrors').style.display, 'flex', 'caixa de erros');
    },
    'digitação espera parar; quem age aplica antes': async () => {
        const h = await start();
        type(animation('digitada'));
        equal(h.app.live.mode.name, 'Exemplo', 'ainda não');
        flushText();
        equal(h.app.live.mode.name, 'digitada', 'na hora');
        type(animation('depois'));
        await until(() => h.app.live.mode.name === 'depois', 'ao parar de digitar');
    },
    'trocar a fórmula joga o worker fora': async () => {
        const h = await start();
        const r = () => h.app.renderers.previewer.resets;
        const before = r();
        applyLiveText(animation('a', {layers: [{type: 'formula', name: 'c', code: 'return "#fff";'}]}));
        applyLiveText(animation('b', {layers: [{type: 'formula', name: 'c', code: 'return "#fff";'}]}));
        equal(r(), before + 1, 'só quando o código muda');
    },
    'fórmula travada apaga o teclado e não é repetida': async () => {
        const h = await start();
        click($('liveTab'));
        let n = 0;
        h.app.renderers.previewer.call = async () => { n++; throw new Error('a fórmula não terminou'); };
        applyLiveText(animation('travada'));
        await sleep(50);
        const calls = n;
        $('liveTime').dispatchEvent(new Event('input'));
        await sleep(50);
        equal(n, calls, 'a mesma versão não vai de novo para o worker');
        assert($('liveErrors').textContent.includes('não terminou'), $('liveErrors').textContent);
    },
    'enviar arquivo não salvo pergunta antes de trocar o texto': async () => {
        const h = await start();
        setView('live');
        applyLiveText(animation('minha'));
        $('liveText').value = animation('minha');
        const file = new File([animation('outra')], 'outra.k5live');
        const choose = () => { const dt = new DataTransfer(); dt.items.add(file); $('liveFile').files = dt.files; };
        choose();
        $('liveFile').dispatchEvent(new Event('change'));
        await answer('Cancelar');
        equal(h.app.live.mode.name, 'minha', 'mantém');
        choose();
        $('liveFile').dispatchEvent(new Event('change'));
        await answer('Descartar');
        await until(() => h.app.live.mode.name === 'outra', 'troca');
        assert(toast().includes('outra.k5live'), toast());
    },
};
