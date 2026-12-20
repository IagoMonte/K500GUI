// O que o worker faz (sem DOM nem bindings, testável em node). As fórmulas de um .k5live só rodam por aqui.
import {compileLiveMode, renderLiveMode, renderFrames} from './livemode.js';

let cachedRev, compiled;
export function handleRender({op, mode, rev, keys, t, fps}) {
    if (op === 'export') return renderFrames(mode, keys, fps);
    if (rev === undefined || rev !== cachedRev) { compiled = compileLiveMode(mode); cachedRev = rev; }
    return renderLiveMode(compiled, keys, t);
}
