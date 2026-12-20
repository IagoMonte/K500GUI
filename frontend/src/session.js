// Sessão (persist.go): a foto da tela vai para o disco a cada mudança.
import {SaveSession} from '../wailsjs/go/main/App';
import {$, toast} from './ui.js';
import {app, P, dirtyAt} from './store.js';

let sessionSig = '', seq = Date.now();

// Manda a foto da tela a cada mudança (e não só ao fechar): assim o que não foi salvo sobrevive.
export function persist() {
    if (!app.onDisk) return;
    const {state, store} = app;
    const d = state.profiles.findIndex((_, i) => dirtyAt(i));
    const sig = JSON.stringify({size: state.size, tab: P().name, order: state.profiles.map((p) => p.name), macros: state.macros, draft: d < 0 ? null : state.profiles[d], liveText: $('liveText').value, liveFile: store.opened?.file ?? '', liveName: store.opened?.name ?? ''});
    if (sig === sessionSig) return;
    sessionSig = sig;
    SaveSession(++seq, JSON.parse(sig)).catch((e) => { sessionSig = ''; toast('Não salvei a sessão: ' + e, 6000); });
}
