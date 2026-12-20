// Web Worker: roda as fórmulas fora da tela. Aqui não existe window.go (um .k5live de terceiros não alcança
// os arquivos nem o teclado) e um laço infinito é resolvido matando o worker (liveclient.js).
import {handleRender} from './liverender.js';

const reply = self.postMessage.bind(self);
self.onmessage = ({data}) => {
    try { reply({id: data.id, result: handleRender(data)}); } catch (e) { reply({id: data.id, error: String(e?.message ?? e)}); }
};
