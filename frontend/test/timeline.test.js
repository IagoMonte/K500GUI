import test from 'node:test';
import assert from 'node:assert/strict';
import {tickStep, rulerTicks, snapTime, fitPps, clampPps, formatTime, MIN_PPS, MAX_PPS} from '../src/timeline-math.js';

// Intenção: os números da régua têm de caber sem se atropelar em qualquer zoom: o passo dos números é o menor "redondo" que deixa
// pelo menos 64px entre eles.
test('passo da régua: o menor valor redondo com pelo menos 64px entre os números', () => {
    assert.equal(tickStep(400), 0.25, '400 px/s: 0,25 s = 100px');
    assert.equal(tickStep(100), 1, '100 px/s: 0,5 s = 50px (apertado), então 1 s');
    assert.equal(tickStep(20), 5, 'afastado: 5 s = 100px');
    assert.equal(tickStep(800), 0.1, 'muito perto: 0,1 s = 80px');
    for (const pps of [20, 37, 80, 120, 333, 800]) assert.ok(tickStep(pps) * pps >= 64, `${pps}px/s deixa ${tickStep(pps) * pps}px`);
});

test('marcas da régua: principais nos múltiplos do passo, secundárias entre elas, até o fim do loop', () => {
    const t = rulerTicks(2, 100);                                   // passo 1 s, secundárias de 0,25 s (25px)
    assert.deepEqual(t.filter((x) => x.major).map((x) => x.t), [0, 1, 2]);
    assert.ok(t.some((x) => !x.major && x.t === 0.25), 'secundária a cada quarto de passo');
    assert.ok(t.every((x) => x.t >= 0 && x.t <= 2 + 1e-9), 'não passa do fim');
    assert.equal(t.filter((x) => x.major && x.label).length, 3, 'cada principal tem rótulo');
});

// Intenção: arrastar um losango encaixa no quadro (1/fps), a menos que o usuário segure Alt para tempo livre.
test('encaixe no tempo: no passo de 1/fps, livre com Alt, sempre dentro de 0..fim', () => {
    assert.equal(snapTime(0.52, 30, false, 4), 0.5333, '16/30');
    assert.equal(snapTime(0.5234, 30, true, 4), 0.523, 'livre: só arredonda para ms');
    assert.equal(snapTime(-1, 30, false, 4), 0);
    assert.equal(snapTime(9, 30, false, 4), 4, 'não passa do fim');
});

test('zoom: ajustar cabe o loop inteiro na largura e o zoom tem limites', () => {
    assert.equal(fitPps(4, 840), 200, '(840 − 40) / 4');
    assert.equal(fitPps(0.01, 840), MAX_PPS, 'loop curtíssimo: não passa do máximo');
    assert.equal(fitPps(1000, 840), MIN_PPS, 'loop enorme: não passa do mínimo');
    assert.equal(clampPps(1), MIN_PPS); assert.equal(clampPps(1e6), MAX_PPS); assert.equal(clampPps(120), 120);
});

test('formato do tempo: segundos com até 2 casas, sem zeros sobrando', () => {
    assert.equal(formatTime(0), '0 s'); assert.equal(formatTime(1.5), '1,5 s'); assert.equal(formatTime(2), '2 s'); assert.equal(formatTime(0.0834), '0,08 s');
});
