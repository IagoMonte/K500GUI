// Regressões dos achados do agente adversarial (2026-12-07).
import test from 'node:test';
import assert from 'node:assert/strict';
import {compileLiveMode, renderLiveMode, parseLiveMode} from '../src/livemode.js';
import {ensureFramesLayer, frameColors, layerSampler} from '../src/framedit.js';
import {createRenderer} from '../src/liveclient.js';
import {handleRender} from '../src/liverender.js';
import {escapeHtml, unsavedAnimation, skippedRemaps, exportFps, isDirty, nextMacroName} from '../src/model.js';

const KEYS = [{id: 'Q', x: 0, y: 0, row: 0, u0: 0, w: 1}, {id: 'W', x: 0.1, y: 0, row: 0, u0: 1, w: 1}];
const mode = (layer) => ({format: 'k500gui-livemode', version: 1, name: 'n', fps: 30, duration: 4, layers: [layer]});

test('(17) fórmula que lança null vira erro na tela, não derruba o render', () => {
    const r = renderLiveMode(compileLiveMode(mode({type: 'formula', code: 'throw null;'})), KEYS, 0);
    assert.equal(r.errors.length, 2);
    assert.match(r.errors[0].message, /null/);
});

test('(17) camada de quadros vazia ganha um quadro para o editor ter onde pintar', () => {
    const {mode: m, index} = ensureFramesLayer(parseLiveMode(JSON.stringify(mode({type: 'frames', frames: []}))));
    assert.equal(m.layers[index].frames.length, 1);
});

// (18) o editor desenha uma miniatura por quadro a cada edição: não pode crescer com o quadrado dos quadros.
test('(18) miniaturas de 1500 quadros saem em menos de 2 s e iguais ao quadro a quadro', () => {
    const frames = Array.from({length: 1500}, (_, i) => ({t: i / 400, keys: {Q: i % 2 ? '#ff0000' : '#0000ff'}}));
    const m = parseLiveMode(JSON.stringify(mode({type: 'frames', frames})));
    const start = Date.now(), sample = layerSampler(m, 0, KEYS);
    const all = frames.map((f) => sample(f.t));
    assert.ok(Date.now() - start < 2000, `levou ${Date.now() - start} ms`);
    for (const i of [0, 1, 700, 1499]) assert.deepEqual(all[i], frameColors(m, 0, frames[i].t, KEYS));
});

// (14) fórmula que não termina não pode travar a tela: o worker é morto e a chamada falha; a próxima funciona.
test('(14) render que não responde estoura o tempo e o worker é recriado', async () => {
    let made = 0, killed = 0;
    const factory = () => {
        const w = {terminate: () => { killed++; }, postMessage(msg) {
            if (msg.hang) return;
            queueMicrotask(() => w.onmessage({data: {id: msg.id, result: 'ok'}}));
        }};
        made++;
        return w;
    };
    const r = createRenderer(factory);
    await assert.rejects(r.call({hang: true}, 20), /não terminou/);
    assert.equal(await r.call({}, 1000), 'ok');
    assert.equal(made, 2);
    assert.equal(killed, 1);
});

test('(14) o trabalho do worker devolve quadro, exportação e erro de arquivo', () => {
    const m = mode({type: 'formula', code: 'return [0, 0, 255];'});
    assert.equal(handleRender({op: 'frame', mode: m, keys: KEYS, t: 0}).colors[0].b, 255);
    assert.deepEqual(handleRender({op: 'export', mode: m, keys: KEYS, fps: 1}).frames[0].Q, [0, 0, 255]);
});

test('(16) texto de arquivo editado à mão nunca vira HTML', () => {
    assert.equal(escapeHtml('<img src=x onerror="a()">&'), '&lt;img src=x onerror=&quot;a()&quot;&gt;&amp;');
});

test('(5) só o que não está salvo em lugar nenhum precisa de pergunta antes de ser trocado', () => {
    assert.equal(unsavedAnimation('abc', 'exemplo', [{text: 'abc'}]), false);
    assert.equal(unsavedAnimation('exemplo', 'exemplo', []), false);
    assert.equal(unsavedAnimation('  ', 'exemplo', []), false);
    assert.equal(unsavedAnimation('meu rascunho', 'exemplo', [{text: 'abc'}]), true);
});

test('(8) o app diz quais remaps ficam de fora no layout atual', () => {
    assert.deepEqual(skippedRemaps({F1: 'key.A', Q: 'key.B'}, {Q: {editable: true}}), ['F1']);
});

test('(17) fps fracionário do arquivo vira o inteiro que o teclado aceita', () => {
    assert.equal(exportFps(29.97), 30);
    assert.equal(exportFps(0.2), 1);
});

test('perfil igual com chaves em outra ordem não é "não salvo"', () => {
    assert.equal(isDirty({k: {a: 1, b: 2}}, {k: {b: 2, a: 1}}), false);
    assert.equal(isDirty({k: {a: 1}}, {k: {a: 2}}), true);
});

test('macro nova nunca repete nome', () => {
    assert.equal(nextMacroName([{name: 'x'}, {name: 'Nova macro 3'}]), 'Nova macro 4');
});

test('(10) o worker de exportação pode ser descartado para uma animação não contaminar a próxima', async () => {
    let killed = 0;
    const r = createRenderer(() => { const w = {terminate: () => { killed++; }, postMessage: (m) => queueMicrotask(() => w.onmessage({data: {id: m.id, result: 1}}))}; return w; });
    await r.call({}, 100);
    r.reset();
    assert.equal(killed, 1);
    assert.equal(await r.call({}, 100), 1);
});
