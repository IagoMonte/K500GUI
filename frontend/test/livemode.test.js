import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync, readdirSync} from 'node:fs';
import {parseLiveMode, serializeLiveMode, validateLiveMode, compileLiveMode, renderLiveMode, renderFrames, uniqueErrors, cssColor, loopTime, FORMAT, VERSION} from '../src/livemode.js';

// Teclas como as que o buildKeys entrega (x/y normalizados, u0/w em unidades de tecla).
const keys = ['Q', 'W', 'E', 'A', 'S'].map((id, i) => ({id, x: ((i % 3) + 0.5) / 3, y: Math.floor(i / 3) * 0.5, row: Math.floor(i / 3), u0: i % 3, w: 1, seq: i, n: 5}));
const mode = (layers, extra = {}) => ({format: FORMAT, version: VERSION, name: 't', fps: 30, duration: 4, layers, ...extra});
const rgbOf = (c) => [c.r, c.g, c.b].map(Math.round);
const render = (m, t) => renderLiveMode(compileLiveMode(m), keys, t);

// Intenção: o arquivo é texto legível (por pessoas e por IA) que o simulador lê e escreve sem perder nada. Escrever e ler
// de novo tem de dar o mesmo modo; um arquivo estragado é recusado com a lista do que está errado (nada de aceitar calado).
test('arquivo: serializar e ler de volta reproduz o modo, e o texto é estável', () => {
    const m = mode([{type: 'formula', name: 'f', code: 'return hsv(t * 90, 1, 1);'}, {type: 'frames', name: 'q', frames: [{t: 0, keys: {W: '#ff0000'}}]}]);
    const text = serializeLiveMode(m);
    assert.deepEqual(parseLiveMode(text), parseLiveMode(serializeLiveMode(parseLiveMode(text))));
    assert.equal(serializeLiveMode(parseLiveMode(text)), text);
    assert.ok(text.includes('\n'), 'legível: com quebras de linha');
});

test('arquivo: o que está errado é recusado com mensagens claras', () => {
    assert.throws(() => parseLiveMode('{nao e json'), /JSON/);
    assert.throws(() => parseLiveMode(JSON.stringify({format: 'outro', version: 1, layers: []})), /format/);
    assert.throws(() => parseLiveMode(JSON.stringify({format: FORMAT, version: 99, layers: []})), /vers/);
    const erros = validateLiveMode({format: FORMAT, version: VERSION, fps: 0, duration: -1, layers: [{type: 'xyz'}, {type: 'frames', frames: [{t: 1, keys: {W: 'azul'}}, {t: 0.5, keys: {}}]}]});
    for (const trecho of [/fps/, /duration/, /type/, /cor/, /ordem/]) assert.ok(erros.some((e) => trecho.test(e)), `faltou o erro ${trecho}: ${erros.join(' | ')}`);
    assert.deepEqual(validateLiveMode(mode([{type: 'formula', code: 'return null;'}])), []);
});

// Intenção: a fórmula é o caminho para uma IA gerar animações: recebe tempo e posição da tecla e devolve uma cor.
test('fórmula: recebe t, posição e tecla e devolve a cor; as formas de cor aceitas', () => {
    const f = (code) => render(mode([{type: 'formula', code}]), 1.5).colors;
    assert.deepEqual(f('return [255, 0, 0];').map(rgbOf)[0], [255, 0, 0]);
    assert.deepEqual(f('return "#00ff00";').map(rgbOf)[0], [0, 255, 0]);
    assert.deepEqual(f('return {h: 240, s: 1, v: 1};').map(rgbOf)[0], [0, 0, 255]);
    assert.deepEqual(f('return hsv(120, 1, 1);').map(rgbOf)[0], [0, 255, 0]);
    // recebe os dados da tecla: só a tecla "S" acende, e t chega em segundos
    const c = f('return id === "S" && t === 1.5 ? [9, 8, 7] : null;');
    assert.deepEqual(rgbOf(c[4]), [9, 8, 7]);
    assert.equal(c[0].a, 0, 'null = transparente (tecla não pintada por esta camada)');
});

test('fórmula: x e y normalizados e col/row chegam à fórmula', () => {
    const c = render(mode([{type: 'formula', code: 'return [x * 255, y * 255, row * 100 + col];'}]), 0).colors;
    assert.equal(Math.round(c[0].r), Math.round(keys[0].x * 255));
    assert.equal(Math.round(c[3].g), Math.round(keys[3].y * 255));
});

// Intenção (Rule 9, falhar alto): fórmula com erro NUNCA some em silêncio: a tecla fica transparente e o erro é devolvido
// com a camada e a tecla, para a UI mostrar. Erro de sintaxe é pego ao compilar.
test('fórmula com erro: reportada com camada e tecla, não derruba o resto', () => {
    const r = render(mode([{type: 'formula', name: 'ruim', code: 'if (id === "W") throw new Error("boom"); return [1, 2, 3];'}]), 0);
    assert.equal(r.errors.length, 1);
    assert.deepEqual([r.errors[0].layer, r.errors[0].key], ['ruim', 'W']);
    assert.match(r.errors[0].message, /boom/);
    assert.equal(r.colors[1].a, 0, 'a tecla com erro fica apagada');
    assert.deepEqual(rgbOf(r.colors[0]), [1, 2, 3], 'as outras teclas seguem');
    const comp = compileLiveMode(mode([{type: 'formula', name: 'sintaxe', code: 'return [1, 2'}]));
    assert.ok(comp.errors.length === 1 && comp.errors[0].layer === 'sintaxe', 'erro de sintaxe na compilação');
});

test('fórmula: devolver cor inválida (NaN, canal fora) é erro, não cor torta', () => {
    const r = render(mode([{type: 'formula', name: 'nan', code: 'return [NaN, 0, 0];'}]), 0);
    assert.equal(r.errors.length, keys.length);
    assert.ok(r.colors.every((c) => c.a === 0));
});

// Intenção: quadros-chave por tecla. O valor da tecla num instante é a interpolação entre os quadros que a citam; o modo
// repete a cada `duration` (loop). Tecla que nenhum quadro cita fica transparente.
test('quadros: interpolação linear entre quadros-chave da mesma tecla', () => {
    const m = mode([{type: 'frames', interp: 'linear', frames: [{t: 0, keys: {W: '#000000'}}, {t: 2, keys: {W: '#ff0000'}}]}], {duration: 4});
    assert.equal(rgbOf(render(m, 0).colors[1])[0], 0);
    assert.equal(rgbOf(render(m, 1).colors[1])[0], 128);
    assert.equal(rgbOf(render(m, 2).colors[1])[0], 255);
    assert.equal(render(m, 1).colors[0].a, 0, 'tecla que nenhum quadro cita fica transparente');
});

test('quadros: "hold" segura a cor até o próximo quadro; o loop volta ao começo', () => {
    const m = mode([{type: 'frames', interp: 'hold', frames: [{t: 0, keys: {W: '#0000ff'}}, {t: 2, keys: {W: '#ff0000'}}]}], {duration: 4});
    assert.deepEqual(rgbOf(render(m, 1.9).colors[1]), [0, 0, 255]);
    assert.deepEqual(rgbOf(render(m, 2.1).colors[1]), [255, 0, 0]);
    assert.deepEqual(rgbOf(render(m, 3.9).colors[1]), [255, 0, 0], 'depois do último quadro segura a cor');
    assert.deepEqual(rgbOf(render(m, 4.1).colors[1]), [0, 0, 255], 'o loop recomeça em duration');
});

test('quadros: cada tecla tem a sua própria linha do tempo', () => {
    const m = mode([{type: 'frames', interp: 'linear', frames: [{t: 0, keys: {W: '#000000', A: '#ff0000'}}, {t: 1, keys: {W: '#ffffff'}}, {t: 2, keys: {A: '#000000'}}]}], {duration: 2});
    const c = render(m, 1).colors;
    assert.deepEqual(rgbOf(c[1]), [255, 255, 255], 'W chegou no quadro 1');
    assert.deepEqual(rgbOf(c[3]), [128, 0, 0], 'A está no meio entre os quadros 0 e 2');
});

// Intenção: camadas compõem como em um editor de imagem: a de cima cobre a de baixo conforme a opacidade; máscara limita
// a camada a certas teclas; "add" soma (efeito de luz).
test('camadas: over com opacidade, máscara e add', () => {
    const base = {type: 'formula', code: 'return [100, 100, 100];'};
    const over = (extra) => render(mode([base, {type: 'formula', code: 'return [200, 0, 0];', ...extra}]), 0).colors;
    assert.deepEqual(rgbOf(over({})[0]), [200, 0, 0]);
    assert.deepEqual(rgbOf(over({opacity: 0.5})[0]), [150, 50, 50]);
    const masked = over({mask: ['W']});
    assert.deepEqual(rgbOf(masked[1]), [200, 0, 0]);
    assert.deepEqual(rgbOf(masked[0]), [100, 100, 100], 'fora da máscara fica a camada de baixo');
    assert.deepEqual(rgbOf(over({blend: 'add'})[0]), [255, 100, 100], 'add soma e satura em 255');
});

test('renderizar é determinístico e não muda as teclas recebidas', () => {
    const m = mode([{type: 'formula', code: 'return hsv(t * 50 + i * 30, 1, 1);'}]);
    const antes = JSON.stringify(keys);
    assert.deepEqual(render(m, 2.2), render(m, 2.2));
    assert.equal(JSON.stringify(keys), antes);
});

// Intenção: os exemplos que acompanham a especificação (e que uma IA usa como modelo) têm de ser válidos e renderizar sem erro.
test('os exemplos do livemode.md leem, renderizam sem erro e acendem teclas', () => {
    const dir = new URL('./fixtures/', import.meta.url);
    const files = readdirSync(dir).filter((f) => f.endsWith('.k5live'));
    assert.ok(files.length >= 2);
    const ks = ['W', 'A', 'S', 'D', 'Q', 'E'].map((id, i) => ({id, x: (i + 0.5) / 6, y: i % 2 ? 0.5 : 0.25, row: i % 2, u0: i * 2, w: 1, seq: i, n: 6}));
    for (const f of files) {
        const m = parseLiveMode(readFileSync(new URL(f, dir), 'utf8'));
        const c = compileLiveMode(m);
        for (const t of [0, 0.7, 1.9, 3.3]) {
            const r = renderLiveMode(c, ks, t);
            assert.deepEqual(r.errors, [], `${f} em t=${t}`);
        }
        assert.ok([0.5, 1, 1.5].some((t) => renderLiveMode(c, ks, t).colors.some((x) => x.a > 0 && x.r + x.g + x.b > 30)), `${f} nunca acende nada`);
        assert.deepEqual(parseLiveMode(serializeLiveMode(m)), m, `${f}: ler, gravar e ler de novo muda o modo`);
    }
});

// ---- auxiliares da tela ----
// Intenção: uma fórmula com erro falha em TODAS as teclas A CADA quadro (30x por segundo). A lista que o usuário vê tem de
// juntar repetições (camada + tecla + mensagem), contar quantas vezes ocorreu e cortar o excesso dizendo quantos ficaram de fora.
test('uniqueErrors: junta repetições, conta e informa o que foi cortado', () => {
    const e = (layer, key, message) => ({layer, key, message});
    const lista = [e('a', 'W', 'x'), e('a', 'W', 'x'), e('a', 'W', 'x'), e('a', 'Q', 'x'), e('b', null, 'sintaxe')];
    const r = uniqueErrors(lista, 10);
    assert.deepEqual(r.list.map((i) => [i.layer, i.key, i.count]), [['a', 'W', 3], ['a', 'Q', 1], ['b', null, 1]]);
    assert.equal(r.hidden, 0);
    const corte = uniqueErrors(Array.from({length: 9}, (_, i) => e('a', 'K' + i, 'x')), 4);
    assert.equal(corte.list.length, 4); assert.equal(corte.hidden, 5);
    assert.deepEqual(uniqueErrors([], 4), {list: [], hidden: 0});
});

// Intenção: o preview mostra a cor que o live mode manda; alfa ~0 é tecla apagada (transparente, borda preta como nos efeitos).
test('cssColor: tecla apagada é transparente, o resto vira rgba', () => {
    assert.equal(cssColor({r: 0, g: 0, b: 0, a: 0}), 'transparent');
    assert.equal(cssColor({r: 255, g: 0, b: 128, a: 1}), 'rgba(255,0,128,0.95)');
    assert.equal(cssColor({r: 10.4, g: 20.6, b: 30, a: 0.6}), 'rgba(10,21,30,0.57)');
});

// Intenção: o cursor do preview mostra a posição dentro do loop (0..duration), mesmo com t acumulando sem limite.
test('loopTime: posição dentro do loop, nunca negativa', () => {
    assert.equal(loopTime(5.5, 4), 1.5);
    assert.equal(loopTime(-0.5, 4), 3.5);
    assert.equal(loopTime(8, 4), 0);
});

// ---- exportação para o serviço de tray ----
// Intenção: o serviço só toca quadros prontos; por isso o loop gravado tem de ser o mesmo que o preview mostra, sem emenda
// (o quadro depois do último é o primeiro), e uma fórmula quebrada não pode virar um loop preto sem ninguém saber.
test('exportação: duration x fps quadros, cada um é o que o preview mostra naquele instante', () => {
    const m = mode([{type: 'frames', name: 'q', frames: [{t: 0, keys: {W: '#000000'}}, {t: 1, keys: {W: '#ff0000'}}]}], {duration: 2, fps: 10});
    const {frames, errors} = renderFrames(m, keys);
    assert.equal(frames.length, 20);
    assert.deepEqual(errors, []);
    const at = (t) => rgbOf(render(m, t).colors[1]);
    for (const i of [0, 3, 10, 19]) assert.deepEqual(frames[i].W ?? [0, 0, 0], at(i / 10), `quadro ${i}`);
});

test('exportação: o loop fecha sem emenda (o instante duration é o quadro 0)', () => {
    const m = mode([{type: 'frames', name: 'q', frames: [{t: 0, keys: {W: '#ff0000'}}, {t: 1, keys: {W: '#0000ff'}}]}], {duration: 2, fps: 4});
    const {frames} = renderFrames(m, keys);
    assert.deepEqual(frames[0].W, rgbOf(render(m, 2).colors[1]));
});

test('exportação: teclas apagadas ficam de fora e a transparência escurece a cor (o LED não tem alfa)', () => {
    const m = mode([{type: 'frames', name: 'q', opacity: 0.5, frames: [{t: 0, keys: {W: '#ff8000'}}]}], {duration: 1, fps: 2});
    const {frames} = renderFrames(m, keys);
    assert.deepEqual(Object.keys(frames[0]), ['W']);
    assert.deepEqual(frames[0].W, [128, 64, 0]);
});

test('exportação: erro da fórmula volta junto, nunca calado', () => {
    const m = mode([{type: 'formula', name: 'ruim', code: 'throw new Error("quebrou");'}], {duration: 1, fps: 2});
    const {errors} = renderFrames(m, keys);
    assert.ok(errors.some((e) => /quebrou/.test(e.message) && e.layer === 'ruim'));
});

test('exportação: duration x fps que passa do limite do serviço é recusado, não cortado', () => {
    assert.throws(() => renderFrames(mode([{type: 'formula', code: 'return null;'}], {duration: 700, fps: 30}), keys), /quadros/);
});

// ---- layer oculta (campo `hidden`) ----
// Intenção: ocultar uma layer (o olho do painel) a tira da animação de verdade: no preview, no envio ao teclado e no
// .k5frames. Não apaga nada: o conteúdo continua no arquivo para o usuário mostrar de novo.
test('layer oculta não pinta nada, e uma fórmula oculta nem roda (nem acusa erro)', () => {
    const m = mode([
        {type: 'frames', name: 'base', frames: [{t: 0, keys: {Q: '#ff0000'}}]},
        {type: 'frames', name: 'topo', hidden: true, frames: [{t: 0, keys: {Q: '#0000ff'}}]},
        {type: 'formula', name: 'quebrada', hidden: true, code: 'throw new Error("não devia rodar");'},
    ]);
    const r = render(m, 0);
    assert.deepEqual(rgbOf(r.colors[0]), [255, 0, 0], 'a Q fica com a layer de baixo');
    assert.deepEqual(r.errors, [], 'fórmula oculta não é executada');
    const sintaxe = mode([{type: 'formula', name: 'ruim', hidden: true, code: 'return (;'}]);
    assert.deepEqual(compileLiveMode(sintaxe).errors, [], 'nem erro de sintaxe de layer oculta é cobrado');
});

test('layer oculta: o arquivo guarda hidden só quando é verdade e valida o tipo', () => {
    const oculta = parseLiveMode(serializeLiveMode(mode([{type: 'frames', name: 'q', hidden: true, frames: [{t: 0, keys: {}}]}])));
    assert.equal(oculta.layers[0].hidden, true);
    const visivel = serializeLiveMode(mode([{type: 'frames', name: 'q', hidden: false, frames: [{t: 0, keys: {}}]}]));
    assert.ok(!visivel.includes('hidden'), 'hidden:false não polui o arquivo');
    assert.ok(validateLiveMode(mode([{type: 'frames', name: 'q', hidden: 'sim', frames: []}])).some((e) => e.includes('hidden')));
});

test('layer oculta some do .k5frames (renderFrames)', () => {
    const m = mode([{type: 'frames', name: 'q', hidden: true, frames: [{t: 0, keys: {Q: '#ff0000'}}]}], {fps: 2, duration: 1});
    assert.deepEqual(renderFrames(m, keys).frames, [{}, {}], 'nenhuma tecla acesa');
});
