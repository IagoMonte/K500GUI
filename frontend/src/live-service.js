// Teclado: o serviço de live (k500live, na bandeja) toca os quadros; o app só traduz e manda.
import {LiveSend, LiveStop, LiveStatus} from '../wailsjs/go/main/App';
import {$, toast} from './ui.js';
import {app} from './store.js';
import {exportFps} from './model.js';
import {flushText} from './live-preview.js';
import {refreshRuleButton} from './apply.js';

export function paintSvc() {
    const {svc} = app;
    const st = svc.st, el = $('liveSvc');
    let text = 'Consultando o serviço…', bad = false;
    if (svc.err) { text = svc.err; bad = true; }
    else if (st && !st.running) text = 'Serviço do teclado fora do ar: abre ao enviar.';
    else if (st && st.state === 'playing') text = `Tocando no teclado · ${st.frames} quadros a ${st.fps} fps`;
    else if (st && st.state === 'error') { text = `Serviço com erro: ${st.error}`; bad = true; }
    else if (st) text = 'Serviço pronto · nada tocando no teclado';
    if (el.textContent !== text) el.textContent = text;
    el.style.color = bad ? 'var(--danger)' : '';
    $('liveSend').disabled = svc.busy;
    $('liveStopKb').disabled = svc.busy || !(st && st.running && st.state === 'playing');
}
export async function refreshSvc() {
    const {svc} = app;
    try { svc.st = await LiveStatus(); } catch (e) { svc.st = null; svc.err = `Estado do serviço: ${e}`; }
    paintSvc();
}
// Enquanto a aba está aberta, consulta o serviço a cada 1,5 s: o clique na bandeja também liga e desliga o live.
export function pollSvc(on) {
    const {svc} = app;
    clearInterval(svc.timer); svc.timer = 0;
    if (on) { refreshSvc(); svc.timer = setInterval(refreshSvc, 1500); }
}

export async function sendToKeyboard() {
    const {svc, live} = app, {exporter} = app.renderers;
    if (svc.busy) return;
    flushText();
    if (live.parseError || !live.mode) { svc.err = 'Corrija o arquivo antes de enviar (veja os erros).'; paintSvc(); return; }
    svc.busy = true; svc.err = ''; $('liveSend').textContent = 'Preparando…'; paintSvc();
    try {
        const mode = live.mode, size = app.state.size, fps = exportFps(mode.fps);
        exporter.reset();
        svc.preparing = true;
        const {frames, errors} = await exporter.call({op: 'export', mode, keys: live.keys, fps}, 60000).finally(() => { svc.preparing = false; });
        if (errors.length) throw new Error(`A fórmula tem erros (${errors[0].layer}: ${errors[0].message}): nada foi enviado.`);
        svc.inflight = LiveSend(size, fps, frames);
        await svc.inflight;
        toast('Enviado ao teclado');
    } catch (e) {
        svc.err = e.message === 'cancelado' ? 'Envio cancelado por causa do Aplicar. Envie de novo.' : String(e.message || e);
        toast('Não enviou ao teclado');
    }
    svc.busy = false; $('liveSend').textContent = 'Enviar ao teclado'; refreshRuleButton(); await refreshSvc();
}

export function bindLiveService() {
    const {svc} = app;
    $('liveSend').onclick = sendToKeyboard;
    $('liveStopKb').onclick = async () => {
        svc.busy = true; svc.err = ''; paintSvc();
        try { await LiveStop(); toast('Live parado: o teclado volta ao perfil em ~4 s'); } catch (e) { svc.err = String(e.message || e); }
        svc.busy = false; await refreshSvc();
    };
}
