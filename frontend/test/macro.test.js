import test from 'node:test';
import assert from 'node:assert/strict';
import {MacroRecorder, MAX_WAIT_MS, bindMacro, setKeyAction, resetKey, stepText, macroSeconds} from '../src/model.js';

const profile = () => ({keyMap: {}, binds: {}});
const name = (id) => ({'key.A': 'A', 'key.B': 'B', 'mod.LCtrl': 'LCtrl', 'mouse.left': 'Botão esquerdo'}[id] || id);

// Intenção: o tempo gravado é o tempo que o usuário levou ENTRE os eventos; a espera fica no evento de
// antes (é assim que o teclado guarda), e o último evento não espera ninguém.
test('gravador põe a espera no evento anterior', () => {
    const r = new MacroRecorder();
    assert.ok(r.event('key.A', false, 1000));
    assert.ok(r.event('key.A', true, 1120));
    assert.ok(r.event('key.B', false, 1620));
    assert.ok(r.event('key.B', true, 1700));
    assert.deepEqual(r.finish(), [
        {key: 'key.A', wait: 120}, {key: 'key.A', up: true, wait: 500}, {key: 'key.B', wait: 80}, {key: 'key.B', up: true, wait: 0},
    ]);
});

// Intenção: o repeat do teclado (segurar a tecla) não pode virar 30 apertos, e soltar o que nunca foi
// apertado (a tecla já estava pressionada ao começar a gravar) não gera passo: o Go recusa os dois.
test('gravador ignora repetição e soltura sem aperto', () => {
    const r = new MacroRecorder();
    assert.equal(r.event('key.A', true, 10), false, 'soltou sem ter apertado');
    assert.equal(r.event('key.A', false, 20), true);
    assert.equal(r.event('key.A', false, 60), false, 'repeat');
    assert.equal(r.event('key.A', true, 90), true);
    assert.equal(r.finish().length, 2);
});

// Intenção: parar a gravação com a tecla ainda apertada solta a tecla (senão o Go recusa a macro e,
// se aceitasse, a tecla ficaria presa no PC).
test('gravador solta o que ficou apertado ao parar, na ordem inversa', () => {
    const r = new MacroRecorder();
    r.event('mod.LCtrl', false, 0);
    r.event('key.A', false, 100);
    const s = r.finish();
    assert.deepEqual(s.map((x) => [x.key, !!x.up]), [['mod.LCtrl', false], ['key.A', false], ['key.A', true], ['mod.LCtrl', true]]);
});

// Intenção: o usuário que sai para tomar um café com a gravação aberta não grava uma macro de 20 minutos
// (o teclado só guarda até MAX_WAIT_MS por evento).
test('gravador limita a espera ao máximo do teclado', () => {
    const r = new MacroRecorder();
    r.event('key.A', false, 0);
    r.event('key.A', true, 20 * 60 * 1000);
    assert.equal(r.finish()[0].wait, MAX_WAIT_MS);
});

test('gravador arredonda para ms inteiros', () => {
    const r = new MacroRecorder();
    r.event('key.A', false, 0);
    r.event('key.A', true, 12.6);
    assert.equal(r.finish()[0].wait, 13);
});

// Intenção: vincular uma macro tira o remap da tecla (e o contrário): a tecla faz UMA coisa. Sem isso a
// tela mostraria o remap e o teclado dispararia a macro.
test('vincular macro tira o remap e remapear tira o vínculo', () => {
    const p = profile();
    p.keyMap.Q = 'key.W';
    bindMacro(p, 'Q', 2);
    assert.deepEqual(p, {keyMap: {}, binds: {Q: 2}});
    assert.equal(setKeyAction(p, 'Q', 'key.E', {editable: true, base: 'key.Q'}), true);
    assert.deepEqual(p, {keyMap: {Q: 'key.E'}, binds: {}});
    bindMacro(p, 'Q', 0);
    resetKey(p, 'Q');
    assert.deepEqual(p, {keyMap: {}, binds: {}}, 'restaurar padrão também desvincula');
});

test('setKeyAction numa tecla sem célula não mexe no vínculo', () => {
    const p = profile();
    p.binds.F5 = 0;
    assert.equal(setKeyAction(p, 'F5', 'key.Q', {editable: false}), false);
    assert.deepEqual(p.binds, {F5: 0});
});

test('texto do passo e duração total', () => {
    assert.equal(stepText({key: 'key.A', wait: 0}, name), 'A ↓');
    assert.equal(stepText({key: 'key.A', up: true, wait: 50}, name), 'A ↑ · espera 50 ms');
    assert.equal(stepText({key: 'mouse.left', wait: 1500}, name), 'Botão esquerdo ↓ · espera 1,5 s');
    assert.equal(macroSeconds([{wait: 250}, {wait: 1250}]), 1.5);
});
