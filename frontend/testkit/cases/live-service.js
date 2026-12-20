import {start, assert, equal, animation, $, click, toast, until, sleep} from '../harness.js';
import {setView, applyLiveText} from '../../src/live-preview.js';
import {sendToKeyboard, pollSvc, refreshSvc} from '../../src/live-service.js';

export default {
    'envia tamanho, fps inteiro e quadros': async () => {
        const h = await start();
        setView('live');
        applyLiveText(animation('a', {fps: 29.97}));
        $('liveText').value = animation('a', {fps: 29.97});
        await sendToKeyboard();
        equal(h.calls.LiveSend, [['60%', 30, [{Q: [1, 2, 3]}]]], 'argumentos');
        assert(toast().includes('Enviado'), toast());
    },
    'erro na fórmula não manda nada': async () => {
        const h = await start();
        setView('live');
        h.app.renderers.exporter.call = async () => ({frames: [], errors: [{layer: 'c', message: 'x is not defined'}]});
        await sendToKeyboard();
        equal(h.calls.LiveSend, undefined, 'nada enviado');
        assert($('liveSvc').textContent.includes('x is not defined'), $('liveSvc').textContent);
        assert(!$('liveSend').disabled, 'dá para tentar de novo');
    },
    'arquivo inválido não é enviado': async () => {
        const h = await start();
        setView('live');
        applyLiveText('{');
        await sendToKeyboard();
        equal(h.calls.LiveSend, undefined, 'nada');
        assert($('liveSvc').textContent.includes('Corrija'), $('liveSvc').textContent);
    },
    'o estado do serviço controla o botão Parar': async () => {
        let st = {running: true, state: 'playing', frames: 10, fps: 30};
        const h = await start({api: {LiveStatus: () => st, LiveStop: () => { st = {running: true, state: 'stopped'}; }}});
        setView('live');
        await until(() => $('liveSvc').textContent.includes('10 quadros a 30 fps'), 'tocando');
        assert(!$('liveStopKb').disabled, 'dá para parar');
        click($('liveStopKb'));
        await until(() => $('liveStopKb').disabled, 'parado');
        st = {running: false};
        await refreshSvc();
        assert($('liveSvc').textContent.includes('fora do ar'), $('liveSvc').textContent);
        equal(h.calls.LiveStop.length, 1, 'uma vez');
    },
    'só consulta o serviço com a aba aberta': async () => {
        const h = await start();
        equal(h.calls.LiveStatus, undefined, 'fechada');
        pollSvc(true);
        await until(() => h.app.svc.timer, 'ligar');
        pollSvc(false);
        const n = h.calls.LiveStatus.length;
        await sleep(30);
        equal([h.app.svc.timer, h.calls.LiveStatus.length], [0, n], 'desligado');
    },
};
