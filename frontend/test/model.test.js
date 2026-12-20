import test from 'node:test';
import assert from 'node:assert/strict';
import {COLORS, hexA, keyGlow, usesColor, isDirty, deleteMacro, macroUsage, toggleKey, clone} from '../src/model.js';

const led = (over = {}) => ({mode: 'static', color: '#ff3b30', bri: 3, spd: 2, keys: {}, ...over});

// visual.md §4: alpha do brilho = 0.15 + brilho·0.2
test('hexA converte #rrggbb em rgba com o alpha dado', () => {
    assert.equal(hexA('#ff3b30', 0.75), 'rgba(255,59,48,0.75)');
});

test('LED desligado apaga todas as teclas, até as com cor própria', () => {
    const l = led({mode: 'off', keys: {W: '#00ff00'}});
    assert.equal(keyGlow(l, 'W', 0), 'transparent');
    assert.equal(keyGlow(l, 'A', 1), 'transparent');
});

// Prioridade (visual.md §6): off → apagado; estático → cor da tecla, senão a global.
// Mudou em 2026-12-01: antes a cor própria vencia até o arco-íris, mas o teclado ignora o
// RGB_COLOR nos efeitos nativos (FORMATO.md), então o preview só a mostra no estático.
test('no estático a cor própria da tecla vence a cor global', () => {
    const l = led({mode: 'static', keys: {W: '#00ff00'}});
    assert.equal(keyGlow(l, 'W', 3), hexA('#00ff00', '0.75'));
    assert.equal(keyGlow(l, 'A', 3), hexA('#ff3b30', '0.75'));
});

// O preview tem de mostrar o que o teclado faz: efeitos nativos usam as cores rainbow do
// próprio teclado e ignoram a cor global e as cores por tecla.
test('efeitos nativos mostram arco-íris e ignoram cor global e por tecla', () => {
    for (const mode of ['breath', 'wave', 'rainbow', 'reactive', 'zigzag', 'reactive-cross']) {
        const l = led({mode, color: '#ffffff', keys: {W: '#00ff00'}});
        assert.equal(keyGlow(l, 'W', 2), hexA(COLORS[2], '0.75'), mode);
        assert.equal(keyGlow(l, 'A', 9), hexA(COLORS[2], '0.75'), mode);
    }
});

test('sem cor própria usa a global; brilho maior deixa o alpha maior', () => {
    assert.equal(keyGlow(led({bri: 1}), 'A', 0), hexA('#ff3b30', '0.35'));
    assert.equal(keyGlow(led({bri: 4}), 'A', 0), hexA('#ff3b30', '0.95'));
});

test('arco-íris varia a cor por posição e repete a cada 7 teclas', () => {
    const l = led({mode: 'rainbow'});
    assert.equal(keyGlow(l, 'A', 0), hexA(COLORS[0], '0.75'));
    assert.equal(keyGlow(l, 'A', 1), hexA(COLORS[1], '0.75'));
    assert.equal(keyGlow(l, 'A', 7), hexA(COLORS[0], '0.75'));
});

// Aplicar fica desativado sem pendências: depende de comparar por valor, não por referência.
test('isDirty compara por valor', () => {
    const a = {x: {y: [1, 2]}};
    assert.equal(isDirty(clone(a), a), false);
    const b = clone(a);
    b.x.y.push(3);
    assert.equal(isDirty(b, a), true);
});

// visual.md §4: "Excluir remove a macro e desfaz os vínculos em todos os perfis."
test('deleteMacro remove vínculos da macro excluída em todos os perfis', () => {
    const s = {macros: [{}, {}, {}], profiles: [{binds: {Q: 1, W: 0}}, {binds: {E: 1}}]};
    deleteMacro(s, 1);
    assert.equal(s.macros.length, 2);
    assert.deepEqual(s.profiles[0].binds, {W: 0});
    assert.deepEqual(s.profiles[1].binds, {});
});

// Sem reindexar, um vínculo passaria a apontar para a macro errada.
test('deleteMacro reindexa vínculos de macros posteriores', () => {
    const s = {macros: [{}, {}, {}], profiles: [{binds: {A: 2, B: 0}}]};
    deleteMacro(s, 1);
    assert.deepEqual(s.profiles[0].binds, {A: 1, B: 0});
});

test('macroUsage conta quantas teclas do perfil usam a macro', () => {
    const p = {binds: {F5: 0, Q: 1, W: 1}};
    assert.equal(macroUsage(p, 1), 2);
    assert.equal(macroUsage(p, 2), 0);
});

// visual.md §4: Ctrl/Shift/Cmd + clique adiciona ou remove da seleção.
test('toggleKey adiciona e remove sem mutar a seleção original', () => {
    const s = ['A'];
    assert.deepEqual(toggleKey(s, 'B'), ['A', 'B']);
    assert.deepEqual(toggleKey(['A', 'B'], 'A'), ['B']);
    assert.deepEqual(s, ['A']);
});

// Só o modo estático usa o RGB_COLOR; os efeitos nativos do teclado usam as próprias cores rainbow
// (firmware/FORMATO.md). Deixar a paleta ativa neles prometeria uma cor que o teclado ignora.
test('só o modo estático usa a cor escolhida', () => {
    assert.equal(usesColor(led({mode: 'static'})), true);
    for (const mode of ['off', 'breath', 'wave', 'rainbow', 'reactive', 'zigzag', 'reactive-cross']) {
        assert.equal(usesColor(led({mode})), false, mode);
    }
});

// ---- keyMap (remap e marca "modificada") ----
import {effectiveAction, isModified, setKeyAction, resetKey, overrideCount, shortLabel} from '../src/model.js';

const info = {Q: {editable: true, base: 'key.Q', natural: 'key.Q'}, RShift: {editable: true, base: 'key.Up', natural: 'mod.RShift'},
    Ins: {editable: false, base: '', natural: 'key.Ins'}};
const prof = () => ({keyMap: {}});

// Intenção: a ação efetiva é o que a tecla FAZ (override, senão a base); modificada = efetiva diferente da natural.
test('ação efetiva usa o override e cai na base', () => {
    const p = prof();
    assert.equal(effectiveAction(p, 'Q', info.Q), 'key.Q');
    p.keyMap.Q = 'key.E';
    assert.equal(effectiveAction(p, 'Q', info.Q), 'key.E');
});

test('modificada: efetiva ≠ natural (o Full já modifica RShift) e sem célula nunca é modificada', () => {
    const p = prof();
    assert.equal(isModified(p, 'Q', info.Q), false);
    assert.equal(isModified(p, 'RShift', info.RShift), true);
    assert.equal(isModified(p, 'Ins', info.Ins), false);
    p.keyMap.Q = 'key.E';
    assert.equal(isModified(p, 'Q', info.Q), true);
});

// KeyMap guarda só as diferenças da base: voltar ao valor da base apaga o override (senão "desfazer" deixaria sujeira
// e o Aplicar ficaria habilitado sem mudança real).
test('atribuir a ação da base remove o override; tecla sem célula recusa', () => {
    const p = prof();
    assert.equal(setKeyAction(p, 'Q', 'key.E', info.Q), true);
    assert.deepEqual(p.keyMap, {Q: 'key.E'});
    assert.equal(setKeyAction(p, 'Q', 'key.Q', info.Q), true);
    assert.deepEqual(p.keyMap, {});
    assert.equal(setKeyAction(p, 'Ins', 'key.Q', info.Ins), false);
    assert.deepEqual(p.keyMap, {});
});

test('resetKey e contagem de overrides', () => {
    const p = {keyMap: {Q: 'key.E', W: 'key.R'}};
    assert.equal(overrideCount(p), 2);
    resetKey(p, 'Q');
    assert.deepEqual(p.keyMap, {W: 'key.R'});
});

test('rótulo curto: setas viram símbolo e o resto usa o nome', () => {
    assert.equal(shortLabel({id: 'key.Up', name: 'Up'}), '↑');
    assert.equal(shortLabel({id: 'key.Left', name: 'Left'}), '←');
    assert.equal(shortLabel({id: 'key.Q', name: 'Q'}), 'Q');
    assert.equal(shortLabel({id: 'sys.reset', name: 'RESET'}), 'RESET');
    assert.equal(shortLabel({id: 'media.volume-up', name: 'Volume +'}), 'Vol +');
});
