// Chama o worker com tempo limite. Estourou, o worker é morto e o próximo pedido cria outro.
export function createRenderer(factory) {
    let worker = null, seq = 0;
    const pending = new Map();
    function kill(error) {
        worker?.terminate();
        worker = null;
        for (const p of pending.values()) { clearTimeout(p.timer); p.reject(error); }
        pending.clear();
    }
    function start() {
        worker = factory();
        worker.onmessage = ({data}) => {
            const p = pending.get(data?.id);
            if (!p) return;
            pending.delete(data.id); clearTimeout(p.timer);
            if (data.error) p.reject(new Error(data.error)); else p.resolve(data.result);
        };
        worker.onerror = (e) => kill(new Error('o worker falhou: ' + (e?.message ?? 'erro')));
    }
    return {
        // Joga o worker fora: o que uma fórmula mexeu nos globais dele não passa para a próxima.
        reset() { kill(new Error('cancelado')); },
        call(msg, ms) {
            return new Promise((resolve, reject) => {
                if (!worker) start();
                const id = ++seq;
                const timer = setTimeout(() => kill(new Error(`a fórmula não terminou em ${ms / 1000} s (pesada demais ou laço infinito)`)), ms);
                pending.set(id, {resolve, reject, timer});
                worker.postMessage({...msg, id});
            });
        },
    };
}
