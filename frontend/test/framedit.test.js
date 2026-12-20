import test from 'node:test';
import assert from 'node:assert/strict';
import {FORMAT, VERSION, validateLiveMode, compileLiveMode, renderLiveMode} from '../src/livemode.js';
import {framesLayerIndex, ensureFramesLayer, setKeyColors, clearKeys, frameColors, addFrame, duplicateFrame, deleteFrame, setFrameTime,
    transitionFrames, TRANSITIONS, matchLayer, deleteFrames, fillFramesTo, maxFrameCount, fillDeficit, duplicateFrames, fillFrames, extrapolateFrames, soloMode, addLayer, duplicateLayer, deleteLayer, moveLayer, renameLayer, setLayerProp, uniqueLayerName, moveFrame, gradientAt, gradientFrames, setFrames, fillColor, gradientColors, defaultStops, sampleStops, addStopAt, scaleHex, hexToHsv, hsvToHex, setLayerOption, History} from '../src/framedit.js';

const keys = ['Q', 'W', 'E', 'A', 'S', 'D'].map((id, i) => ({id, x: ((i % 3) + 0.5) / 3, y: Math.floor(i / 3), row: Math.floor(i / 3), u0: i % 3, w: 1, seq: i, n: 6}));
const base = (frames, extra = {}) => ({format: FORMAT, version: VERSION, name: 't', fps: 30, duration: 4, layers: [{type: 'frames', name: 'q', blend: 'over', opacity: 1, interp: 'linear', frames}], ...extra});
const f0 = () => base([{t: 0, keys: {W: '#000000'}}, {t: 2, keys: {W: '#ff0000'}}]);
const clone = (m) => JSON.parse(JSON.stringify(m));

// Intenção: o editor nunca produz um arquivo que o motor recuse; toda operação devolve um modo válido, e não muda o original.
test('toda operação devolve um modo válido e não altera o original', () => {
    const m = f0(), antes = JSON.stringify(m);
    const saidas = [
        setKeyColors(m, 0, 0, ['Q'], '#00ff00'), clearKeys(m, 0, 1, ['W']), addFrame(m, 0, 0, keys).mode, duplicateFrame(m, 0, 1).mode,
        deleteFrame(m, 0, 0), setFrameTime(m, 0, 1, 3).mode, setLayerOption(m, 0, 'interp', 'hold'), setLayerOption(m, 'modo', 'duration', 8),
    ];
    for (const s of saidas) assert.deepEqual(validateLiveMode(s), []);
    assert.equal(JSON.stringify(m), antes);
});

test('camada de quadros: acha a primeira e cria uma quando não há', () => {
    assert.equal(framesLayerIndex(f0()), 0);
    const so = {...f0(), layers: [{type: 'formula', name: 'f', code: 'return null;'}]};
    assert.equal(framesLayerIndex(so), -1);
    const r = ensureFramesLayer(so);
    assert.equal(r.index, 1);
    assert.equal(r.mode.layers[1].type, 'frames');
    assert.deepEqual(r.mode.layers[1].frames, [{t: 0, keys: {}}]);
    assert.deepEqual(validateLiveMode(r.mode), []);
    assert.equal(ensureFramesLayer(f0()).index, 0, 'se já existe, reaproveita');
});

// Intenção: pintar numa tecla escreve a cor SÓ naquele quadro e só nas teclas escolhidas.
test('pintar: a cor vai só para as teclas escolhidas, só no quadro escolhido', () => {
    const m = setKeyColors(f0(), 0, 1, ['Q', 'E'], '#00ff00');
    assert.deepEqual(m.layers[0].frames[1].keys, {W: '#ff0000', Q: '#00ff00', E: '#00ff00'});
    assert.deepEqual(m.layers[0].frames[0].keys, {W: '#000000'}, 'o outro quadro não muda');
    assert.throws(() => setKeyColors(f0(), 0, 0, ['Q'], 'azul'), /cor/);
    assert.throws(() => setKeyColors(f0(), 0, 9, ['Q'], '#fff'), /quadro/);
});

test('limpar: a tecla deixa de ter cor própria no quadro e volta a ser interpolada', () => {
    const m = base([{t: 0, keys: {W: '#000000'}}, {t: 1, keys: {W: '#ff0000'}}, {t: 2, keys: {W: '#000000'}}]);
    const sem = clearKeys(m, 0, 1, ['W']);
    assert.deepEqual(sem.layers[0].frames[1].keys, {});
    const cor = (mm, t) => renderLiveMode(compileLiveMode(mm), keys, t).colors[1];
    assert.equal(Math.round(cor(m, 1).r), 255);
    assert.equal(Math.round(cor(sem, 1).r), 0, 'sem a cor do meio, entre dois pretos fica preto');
});

// Intenção: um quadro novo começa IGUAL ao que o usuário via no instante dele (animação quadro a quadro): cores efetivas
// de todas as teclas que a camada pinta, para depois mudar só o que quer. O tempo cai entre o quadro atual e o próximo.
test('quadro novo: copia o que a camada mostra naquele instante e cai entre dois quadros', () => {
    const r = addFrame(f0(), 0, 0, keys);
    const fr = r.mode.layers[0].frames;
    assert.equal(fr.length, 3);
    assert.equal(r.index, 1);
    assert.equal(fr[1].t, 1, 'metade entre 0 e 2');
    assert.equal(fr[1].keys.W, '#800000', 'W estava a meio caminho do preto ao vermelho');
    assert.equal(r.mode.duration, 4);
});

test('quadro novo depois do último: avança um passo e estende o loop se não couber', () => {
    const m = base([{t: 0, keys: {W: '#000000'}}, {t: 3.9, keys: {W: '#ff0000'}}]);
    const r = addFrame(m, 0, 1, keys);
    assert.ok(r.mode.layers[0].frames[2].t > 3.9);
    assert.ok(r.mode.duration > r.mode.layers[0].frames[2].t, 'o loop cobre o último quadro');
    assert.deepEqual(validateLiveMode(r.mode), []);
});

test('duplicar: cópia exata dos quadros logo depois, selecionando a cópia', () => {
    const r = duplicateFrame(f0(), 0, 0);
    assert.equal(r.mode.layers[0].frames.length, 3);
    assert.deepEqual(r.mode.layers[0].frames[1].keys, {W: '#000000'});
    assert.equal(r.index, 1);
    assert.ok(r.mode.layers[0].frames[1].t > 0 && r.mode.layers[0].frames[1].t < 2);
});

test('excluir: tira o quadro e nunca deixa a camada sem nenhum', () => {
    const m = deleteFrame(f0(), 0, 0);
    assert.equal(m.layers[0].frames.length, 1);
    assert.equal(m.layers[0].frames[0].t, 2);
    assert.throws(() => deleteFrame(m, 0, 0), /último/);
});

test('mudar o tempo de um quadro reordena e devolve o novo índice; o tempo fica dentro do loop', () => {
    const m = base([{t: 0, keys: {W: '#000000'}}, {t: 1, keys: {W: '#ff0000'}}, {t: 2, keys: {W: '#0000ff'}}]);
    const r = setFrameTime(m, 0, 0, 1.5);
    assert.deepEqual(r.mode.layers[0].frames.map((f) => f.t), [1, 1.5, 2]);
    assert.equal(r.index, 1);
    assert.deepEqual(r.mode.layers[0].frames[1].keys, {W: '#000000'}, 'o conteúdo foi junto com o quadro');
    assert.equal(setFrameTime(m, 0, 2, 99).mode.layers[0].frames.at(-1).t < 4, true, 'não passa de duration');
    assert.equal(setFrameTime(m, 0, 1, -3).mode.layers[0].frames[0].t, 0);
    assert.throws(() => setFrameTime(m, 0, 1, NaN), /tempo/);
});

test('frameColors: cor efetiva de cada tecla que a camada pinta naquele instante', () => {
    const c = frameColors(f0(), 0, 1, keys);
    assert.deepEqual(c, {W: '#800000'});
});

// Ferramentas de cor
const duo = (a, b) => [{pos: 0, color: a}, {pos: 1, color: b}];

test('preencher e gradiente: cores calculadas pela posição das teclas', () => {
    assert.deepEqual(fillColor(['Q', 'W'], '#112233'), {Q: '#112233', W: '#112233'});
    const g = gradientColors(keys, ['Q', 'W', 'E'], duo('#000000', '#ff0000'), 0);
    assert.equal(g.Q, '#000000'); assert.equal(g.E, '#ff0000'); assert.equal(g.W, '#800000', 'a do meio fica no meio');
    const v = gradientColors(keys, ['Q', 'A'], duo('#0000ff', '#00ff00'), 90);
    assert.equal(v.Q, '#0000ff'); assert.equal(v.A, '#00ff00', '90° vai de cima para baixo');
    assert.deepEqual(gradientColors(keys, ['Q'], duo('#000000', '#ffffff'), 0), {Q: '#000000'}, 'uma tecla só: fica na cor inicial');
});

// Intenção: o ângulo vale no espaço FÍSICO do teclado (largura da tecla em u, linha = 1u), não em coordenadas
// esticadas até 0..1: 45° tem de ir mesmo na diagonal, senão o teclado largo e baixo dobra o ângulo.
test('ângulo: 180° inverte, 45° vai pela diagonal física e 360° é igual a 0°', () => {
    const ids = keys.map((k) => k.id), st = duo('#000000', '#ffffff');
    const h = gradientColors(keys, ids, st, 0), inv = gradientColors(keys, ids, st, 180);
    assert.equal(h.Q, '#000000'); assert.equal(inv.Q, '#ffffff'); assert.equal(inv.E, '#000000', '180° é o contrário');
    assert.deepEqual(gradientColors(keys, ids, st, 360), h);
    const d = gradientColors(keys, ids, st, 45);
    assert.equal(d.Q, '#000000', 'canto superior esquerdo é o começo');
    assert.equal(d.D, '#ffffff', 'canto inferior direito é o fim');
    assert.equal(d.W, d.A, 'W (1,0) e A (0,1) ficam na mesma diagonal física; em coordenadas esticadas (3 de largura, 2 de altura) ficariam diferentes');
});

// Intenção: várias paradas formam um gradiente de várias cores, e o que fica antes da primeira/depois da última
// parada segura a cor da ponta (a barra do editor mostra exatamente isso).
test('paradas: interpola entre vizinhas e segura as pontas', () => {
    const st = [{pos: 0.25, color: '#ff0000'}, {pos: 0.75, color: '#0000ff'}];
    assert.equal(sampleStops(st, 0), '#ff0000');
    assert.equal(sampleStops(st, 0.5), '#800080');
    assert.equal(sampleStops(st, 1), '#0000ff');
    const tres = [{pos: 0, color: '#ff0000'}, {pos: 0.5, color: '#00ff00'}, {pos: 1, color: '#0000ff'}];
    const g = gradientColors(keys, ['Q', 'W', 'E'], tres, 0);
    assert.deepEqual([g.Q, g.W, g.E], ['#ff0000', '#00ff00', '#0000ff'], 'a tecla do meio cai na parada do meio');
});

test('adicionar parada: nasce com a cor que o gradiente já tem ali e mantém a ordem', () => {
    const st = duo('#000000', '#ffffff');
    const r = addStopAt(st, 0.5);
    assert.deepEqual(r.stops.map((x) => x.pos), [0, 0.5, 1]);
    assert.equal(r.stops[r.index].color, '#808080', 'a barra não muda ao adicionar');
    assert.equal(addStopAt(r.stops, 0.25).index, 1, 'índice da nova depois de reordenar');
    assert.deepEqual(st, duo('#000000', '#ffffff'), 'não altera a lista de entrada');
});

// Intenção: parada inválida nunca vira cor no arquivo (cor "#zzz" pararia o motor).
test('gradiente recusa paradas e ângulo inválidos', () => {
    const ids = ['Q', 'W'];
    assert.throws(() => gradientColors(keys, ids, [{pos: 0, color: '#000000'}], 0), /duas/);
    assert.throws(() => gradientColors(keys, ids, duo('#000000', 'vermelho'), 0), /cor/);
    assert.throws(() => gradientColors(keys, ids, [{pos: -0.1, color: '#000000'}, {pos: 1, color: '#ffffff'}], 0), /posição/);
    assert.throws(() => gradientColors(keys, ids, duo('#000000', '#ffffff'), NaN), /ângulo/);
    assert.equal(defaultStops().length, 2);
});

test('brilho e conversões de cor', () => {
    assert.equal(scaleHex('#ff8000', 0.5), '#804000');
    assert.equal(scaleHex('#ff8000', 1), '#ff8000');
    assert.equal(scaleHex('#ff8000', 0), '#000000');
    assert.equal(scaleHex('#abc', 1), '#aabbcc', 'aceita #rgb');
    assert.deepEqual(hexToHsv('#ff0000'), {h: 0, s: 1, v: 1});
    assert.equal(hsvToHex(120, 1, 1), '#00ff00');
    assert.equal(hsvToHex(...Object.values(hexToHsv('#3366cc'))), '#3366cc');
    assert.throws(() => scaleHex('azul', 1), /cor/);
});

test('opções da camada: interpolação, duração, fps e nome do modo', () => {
    assert.equal(setLayerOption(f0(), 0, 'interp', 'hold').layers[0].interp, 'hold');
    assert.equal(setLayerOption(f0(), 'modo', 'duration', 8).duration, 8);
    assert.equal(setLayerOption(f0(), 'modo', 'fps', 60).fps, 60);
    assert.equal(setLayerOption(f0(), 'modo', 'name', 'meu').name, 'meu');
    assert.throws(() => setLayerOption(f0(), 'modo', 'duration', 1), /quadro/, 'o loop não pode ser menor que o último quadro');
    assert.throws(() => setLayerOption(f0(), 0, 'interp', 'x'), /interp/);
});

// Intenção: desfazer e refazer funcionam por instantâneos; uma edição nova depois de desfazer descarta o "refazer".
test('histórico: desfazer, refazer e corte do refazer', () => {
    const h = new History(3);
    h.push('a'); h.push('b');
    assert.equal(h.undo('c'), 'b');
    assert.equal(h.undo('b'), 'a');
    assert.equal(h.undo('a'), null, 'nada mais para desfazer');
    assert.equal(h.redo('a'), 'b');
    h.push('x');
    assert.equal(h.redo('x'), null, 'edição nova limpa o refazer');
    for (const v of ['1', '2', '3', '4']) h.push(v);
    assert.equal(h.undo('5'), '4'); assert.equal(h.undo('4'), '3'); assert.equal(h.undo('3'), '2');
    assert.equal(h.undo('2'), null, 'o limite do histórico descarta o mais antigo');
});

// ---- animação nova ----
import {blankAnimation, nextAnimationName} from '../src/framedit.js';
import {parseLiveMode} from '../src/livemode.js';

// Intenção: "Nova animação" tem de dar um arquivo que o motor aceita sem erro e que o editor de quadros já
// consegue pintar (camada de quadros com um quadro vazio), senão o botão deixa o usuário numa tela quebrada.
test('animação em branco é válida e já tem a camada de quadros pronta para pintar', () => {
    const mode = parseLiveMode(blankAnimation('Minha'));
    assert.equal(mode.name, 'Minha');
    assert.equal(mode.layers.length, 1);
    assert.equal(mode.layers[0].type, 'frames');
    assert.deepEqual(mode.layers[0].frames, [{t: 0, keys: {}}]);
    const again = ensureFramesLayer(mode);
    assert.equal(again.index, 0, 'o editor reaproveita a camada, não cria outra');
    assert.equal(again.mode.layers.length, 1);
});

test('nome da animação nova nunca repete um existente', () => {
    assert.equal(nextAnimationName([]), 'Nova animação 1');
    assert.equal(nextAnimationName(['Nova animação 1', 'Nova animação 3', 'Onda']), 'Nova animação 2');
    assert.equal(nextAnimationName(['Nova animação 1', 'Nova animação 2']), 'Nova animação 3');
});

// ---- reordenar quadros ----
const tres = () => base([{t: 0, keys: {Q: '#ff0000'}}, {t: 1, keys: {Q: '#00ff00'}}, {t: 2.5, keys: {Q: '#0000ff'}}]);

// Intenção: arrastar um quadro troca a SEQUÊNCIA da animação, não os instantes: os tempos (0, 1, 2,5) são os "lugares" da
// linha do tempo e ficam onde estão; só o conteúdo muda de lugar. Senão a animação não mudaria de ordem (o arquivo exige t crescente).
test('mover quadro: o conteúdo anda e os tempos ficam nos mesmos lugares', () => {
    const r = moveFrame(tres(), 0, 0, 2);
    assert.deepEqual(r.mode.layers[0].frames.map((f) => f.t), [0, 1, 2.5]);
    assert.deepEqual(r.mode.layers[0].frames.map((f) => f.keys.Q), ['#00ff00', '#0000ff', '#ff0000']);
    assert.equal(r.index, 2, 'o quadro movido continua selecionado, no lugar novo');
    const back = moveFrame(r.mode, 0, 2, 0);
    assert.deepEqual(back.mode.layers[0].frames, tres().layers[0].frames, 'voltar devolve o original');
});

test('mover quadro: para o mesmo lugar não muda nada, e índice ruim falha alto', () => {
    const m = tres(), antes = JSON.stringify(m);
    assert.deepEqual(moveFrame(m, 0, 1, 1).mode, m);
    assert.equal(JSON.stringify(m), antes, 'o original não é alterado');
    assert.throws(() => moveFrame(m, 0, 0, 3), /inexistente/);
    assert.throws(() => moveFrame(m, 0, -1, 0), /inexistente/);
    assert.deepEqual(validateLiveMode(moveFrame(m, 0, 2, 0).mode), [], 'sempre um modo válido');
});

// ---- gradiente em movimento ----
const ids6 = keys.map((k) => k.id), st2 = [{pos: 0, color: '#000000'}, {pos: 1, color: '#ffffff'}];

// Intenção: o gradiente em movimento COMEÇA igual ao gradiente parado (o que o usuário viu ao montar), e só depois anda.
test('movimento: na fase 0 o gradiente é o mesmo do parado, para deslizar e para girar', () => {
    const parado = gradientColors(keys, ids6, st2, 30);
    assert.deepEqual(gradientAt(keys, ids6, st2, 30, 'slide', 0), parado);
    assert.deepEqual(gradientAt(keys, ids6, st2, 30, 'rotate', 0), parado);
});

// Intenção: o loop emenda sem salto (o último quadro leva ao primeiro): depois de um ciclo inteiro tudo volta ao começo.
test('movimento: uma volta completa devolve o gradiente ao começo', () => {
    for (const motion of ['slide', 'rotate']) {
        assert.deepEqual(gradientAt(keys, ids6, st2, 30, motion, 1), gradientAt(keys, ids6, st2, 30, motion, 0), motion);
    }
});

test('movimento: girar meia volta é o gradiente a 180° mais; deslizar mexe as cores de verdade', () => {
    assert.deepEqual(gradientAt(keys, ids6, st2, 0, 'rotate', 0.5), gradientColors(keys, ids6, st2, 180));
    assert.notDeepEqual(gradientAt(keys, ids6, st2, 0, 'slide', 0.25), gradientAt(keys, ids6, st2, 0, 'slide', 0));
});

// Intenção: "Inverter" muda o sentido do movimento (quadro a quadro anda para o outro lado), sem mudar o ponto de partida.
test('movimento: inverter muda o sentido; a fase negativa é a mesma coisa que 1 menos a fase', () => {
    assert.deepEqual(gradientAt(keys, ids6, st2, 0, 'slide', -0.25), gradientAt(keys, ids6, st2, 0, 'slide', 0.75));
    assert.notDeepEqual(gradientAt(keys, ids6, st2, 0, 'slide', -0.25), gradientAt(keys, ids6, st2, 0, 'slide', 0.25));
});

test('quadros gerados: tempos igualmente espaçados no loop, ciclos multiplicam a volta, outras teclas ficam fixas', () => {
    const f = gradientFrames({keys, ids: ['Q', 'W', 'E'], stops: st2, angle: 0, motion: 'slide', cycles: 1, reverse: false, count: 4, duration: 2, fixed: {S: '#123456'}});
    assert.deepEqual(f.map((x) => x.t), [0, 0.5, 1, 1.5]);
    assert.ok(f.every((x) => x.keys.S === '#123456'), 'a tecla fora do alvo segue igual em todos os quadros');
    assert.deepEqual(Object.keys(f[0].keys).sort(), ['E', 'Q', 'S', 'W']);
    const dois = gradientFrames({keys, ids: ids6, stops: st2, angle: 0, motion: 'slide', cycles: 2, reverse: false, count: 4, duration: 2, fixed: {}});
    assert.deepEqual(dois[2].keys, dois[0].keys, 'com 2 ciclos, metade do loop já é a posição inicial');
    assert.throws(() => gradientFrames({keys, ids: ids6, stops: st2, angle: 0, motion: 'voa', cycles: 1, reverse: false, count: 4, duration: 2, fixed: {}}), /movimento/);
    assert.throws(() => gradientFrames({keys, ids: ids6, stops: st2, angle: 0, motion: 'slide', cycles: 0, reverse: false, count: 4, duration: 2, fixed: {}}), /ciclos/);
    assert.throws(() => gradientFrames({keys, ids: ids6, stops: st2, angle: 0, motion: 'slide', cycles: 1, reverse: false, count: 1, duration: 2, fixed: {}}), /quadros/);
});

test('setFrames troca os quadros da camada por outros válidos e não altera o original', () => {
    const m = tres(), antes = JSON.stringify(m);
    const out = setFrames(m, 0, [{t: 0, keys: {Q: '#111111'}}, {t: 1, keys: {Q: '#222222'}}]);
    assert.equal(out.layers[0].frames.length, 2);
    assert.deepEqual(validateLiveMode(out), []);
    assert.equal(JSON.stringify(m), antes);
    assert.throws(() => setFrames(m, 0, []), /quadro/);
    assert.throws(() => setFrames(m, 0, [{t: 1, keys: {}}, {t: 0, keys: {}}]), /inválida/);
});

// Regressão (usuário, 2026-12-19): com a seta para a direita o gradiente andava para a esquerda, e só "Inverter" o acertava.
// Sem Inverter, o movimento tem de ir NO SENTIDO DA SETA: a faixa desloca para a frente, então uma tecla do meio passa a mostrar
// o que estava ATRÁS dela (aqui, mais escuro, porque o claro fica à frente).
test('deslizar sem inverter anda no sentido do ângulo (a faixa desloca para a frente)', () => {
    const linha = [0, 1, 2, 3, 4].map((i) => ({id: 'k' + i, u0: i, w: 1, row: 0}));
    const ids = linha.map((k) => k.id), st = [{pos: 0, color: '#000000'}, {pos: 1, color: '#ffffff'}];
    const lum = (c) => parseInt(c.slice(1, 3), 16);
    const parado = gradientAt(linha, ids, st, 0, 'slide', 0), depois = gradientAt(linha, ids, st, 0, 'slide', 0.1);
    assert.ok(lum(depois.k2) < lum(parado.k2), 'o meio escureceu: o claro está andando para a direita, como a seta');
    const volta = gradientAt(linha, ids, st, 0, 'slide', -0.1);
    assert.ok(lum(volta.k2) > lum(parado.k2), 'fase negativa (Inverter) anda para o outro lado');
    // 90° (seta para baixo): o mesmo, ao longo das linhas
    const col = [0, 1, 2, 3, 4].map((i) => ({id: 'r' + i, u0: 0, w: 1, row: i}));
    const cids = col.map((k) => k.id);
    assert.ok(lum(gradientAt(col, cids, st, 90, 'slide', 0.1).r2) < lum(gradientAt(col, cids, st, 90, 'slide', 0).r2), 'para baixo também');
});

// ---- brilho do gradiente ----
const rb = [{pos: 0, color: '#ff0000'}, {pos: 1, color: '#0000ff'}];

// Intenção: o brilho escala as cores que o gradiente gera (100% = as cores das paradas, 0% = apagado), em todos os modos.
test('brilho do gradiente escala as cores geradas', () => {
    const cheio = gradientColors(keys, ['Q', 'W', 'E'], rb, 0), meio = gradientColors(keys, ['Q', 'W', 'E'], rb, 0, 50);
    assert.equal(cheio.Q, '#ff0000');
    assert.equal(meio.Q, '#800000', '50% de #ff0000');
    assert.equal(meio.E, '#000080');
    assert.deepEqual(gradientColors(keys, ['Q', 'E'], rb, 0, 0), {Q: '#000000', E: '#000000'}, '0% apaga');
    assert.deepEqual(gradientColors(keys, ['Q', 'E'], rb, 0, 100), gradientColors(keys, ['Q', 'E'], rb, 0), '100% é o padrão');
    for (const motion of ['slide', 'rotate']) {
        assert.equal(gradientAt(keys, ['Q'], rb, 0, motion, 0, 50).Q, '#800000', motion);
    }
});

test('brilho vale para os quadros gerados e não mexe nas teclas fixas', () => {
    const f = gradientFrames({keys, ids: ['Q', 'W'], stops: rb, angle: 0, motion: 'slide', cycles: 1, reverse: false, count: 4, duration: 2, fixed: {S: '#ffffff'}, brightness: 50});
    assert.ok(f.every((x) => x.keys.S === '#ffffff'), 'a tecla fora do alvo não escurece');
    assert.equal(f[0].keys.Q, '#800000');
});

test('brilho inválido é recusado', () => {
    for (const b of [-1, 101, NaN]) assert.throws(() => gradientColors(keys, ['Q'], rb, 0, b), /brilho/, String(b));
});

// ---- layers ----
const pilha = () => ({
    format: FORMAT, version: VERSION, name: 't', fps: 30, duration: 4, layers: [
        {type: 'frames', name: 'fundo', blend: 'over', opacity: 1, interp: 'linear', frames: [{t: 0, keys: {Q: '#ff0000'}}]},
        {type: 'formula', name: 'brilho', blend: 'add', opacity: 0.5, code: 'return null;'},
        {type: 'frames', name: 'topo', blend: 'over', opacity: 1, interp: 'linear', frames: [{t: 0, keys: {W: '#00ff00'}}]},
    ],
});
const nomes = (m) => m.layers.map((l) => l.name);

test('nome de layer nunca repete (a seleção de cada layer é guardada pelo nome)', () => {
    assert.equal(uniqueLayerName(['a', 'b'], 'c'), 'c');
    assert.equal(uniqueLayerName(['a', 'a 2'], 'a'), 'a 3');
    assert.equal(uniqueLayerName([], 'Layer'), 'Layer');
});

// Intenção: layer nova nasce em CIMA da pilha (como no editor de vídeo), vazia, de quadros, e o resto fica como estava.
test('nova layer: no topo, vazia, de quadros, com nome único', () => {
    const m = pilha(), antes = JSON.stringify(m);
    const r = addLayer(m);
    assert.equal(r.index, 3);
    assert.deepEqual(nomes(r.mode), ['fundo', 'brilho', 'topo', 'Layer 4']);
    assert.deepEqual(r.mode.layers[3].frames, [{t: 0, keys: {}}]);
    assert.deepEqual(validateLiveMode(r.mode), []);
    assert.equal(JSON.stringify(m), antes);
    assert.equal(addLayer(r.mode).mode.layers[4].name, 'Layer 5', 'sem repetir');
});

test('duplicar layer: a cópia vai logo acima, com nome novo e conteúdo igual', () => {
    const r = duplicateLayer(pilha(), 0);
    assert.deepEqual(nomes(r.mode), ['fundo', 'fundo 2', 'brilho', 'topo']);
    assert.equal(r.index, 1);
    assert.deepEqual(r.mode.layers[1].frames, r.mode.layers[0].frames);
    r.mode.layers[1].frames[0].keys.Q = '#000000';
    assert.equal(r.mode.layers[0].frames[0].keys.Q, '#ff0000', 'cópia profunda: mexer numa não mexe na outra');
    assert.deepEqual(duplicateLayer(pilha(), 1).mode.layers[2].code, 'return null;', 'fórmula também duplica');
});

test('excluir layer: nunca a última', () => {
    assert.deepEqual(nomes(deleteLayer(pilha(), 1)), ['fundo', 'topo']);
    const so = {...pilha(), layers: [pilha().layers[0]]};
    assert.throws(() => deleteLayer(so, 0), /última/);
    assert.throws(() => deleteLayer(pilha(), 9), /inexistente/);
});

test('mover layer: muda a ordem de empilhamento e devolve o índice novo', () => {
    const r = moveLayer(pilha(), 0, 2);
    assert.deepEqual(nomes(r.mode), ['brilho', 'topo', 'fundo']);
    assert.equal(r.index, 2);
    assert.deepEqual(nomes(moveLayer(pilha(), 1, 1).mode), ['fundo', 'brilho', 'topo']);
    assert.throws(() => moveLayer(pilha(), 0, 3), /inexistente/);
});

test('renomear layer: sem repetir, sem vazio, até 40 caracteres', () => {
    assert.equal(renameLayer(pilha(), 0, '  Chão  ').layers[0].name, 'Chão', 'apara os espaços');
    assert.throws(() => renameLayer(pilha(), 0, 'topo'), /já existe/);
    assert.equal(renameLayer(pilha(), 0, 'fundo').layers[0].name, 'fundo', 'o próprio nome não conta como repetido');
    assert.throws(() => renameLayer(pilha(), 0, '   '), /vazio/);
    assert.throws(() => renameLayer(pilha(), 0, 'x'.repeat(41)), /40/);
});

test('propriedades da layer: blend, opacidade e oculta, com validação', () => {
    const m = pilha();
    assert.equal(setLayerProp(m, 0, 'blend', 'add').layers[0].blend, 'add');
    assert.equal(setLayerProp(m, 0, 'opacity', 0.25).layers[0].opacity, 0.25);
    assert.equal(setLayerProp(m, 2, 'hidden', true).layers[2].hidden, true);
    assert.ok(!('hidden' in setLayerProp(setLayerProp(m, 2, 'hidden', true), 2, 'hidden', false).layers[2]), 'mostrar de novo tira o campo');
    assert.throws(() => setLayerProp(m, 0, 'blend', 'xor'), /blend/);
    assert.throws(() => setLayerProp(m, 0, 'opacity', 2), /opacity/);
    assert.throws(() => setLayerProp(m, 0, 'code', 'x'), /desconhecid/, 'só as propriedades do painel');
    assert.throws(() => setLayerProp(m, 7, 'blend', 'add'), /inexistente/);
});

// Intenção: solo mostra UMA layer sozinha no preview, mesmo a que está oculta no arquivo, sem mexer no arquivo (o envio ao
// teclado usa o modo de verdade, não o do preview).
test('solo: só a layer escolhida fica visível (mesmo oculta) e o original não muda', () => {
    const m = setLayerProp(pilha(), 2, 'hidden', true), antes = JSON.stringify(m);
    const s = soloMode(m, 'topo');
    assert.deepEqual(s.layers.map((l) => !!l.hidden), [true, true, false], 'só a topo aparece, mesmo estando oculta no arquivo');
    assert.equal(JSON.stringify(m), antes);
    assert.equal(soloMode(m, ''), m, 'sem solo devolve o mesmo modo');
    assert.equal(soloMode(m, 'não existe'), m, 'solo de layer que sumiu é ignorado');
    assert.deepEqual(validateLiveMode(s), []);
});

// ---- preencher / repetir / extrapolar quadros ----
const quad = (...cores) => base(cores.map((c, i) => ({t: i, keys: {Q: c}})), {duration: cores.length + 1});
const qs = (r) => r.mode.layers[0].frames.map((f) => f.keys.Q);
const ts = (r) => r.mode.layers[0].frames.map((f) => f.t);

// Intenção (repetir o padrão): com vários quadros selecionados, "Duplicar" copia o BLOCO inteiro logo depois da seleção, com o
// mesmo ritmo, e os quadros que vinham depois andam para frente, sem se perder nem encavalar.
test('duplicar vários quadros repete o padrão com o mesmo ritmo e empurra o resto', () => {
    const m = quad('#ff0000', '#00ff00', '#0000ff');         // t = 0, 1, 2; loop 4
    const r = duplicateFrames(m, 0, [0, 1]);
    assert.deepEqual(qs(r), ['#ff0000', '#00ff00', '#ff0000', '#00ff00', '#0000ff'], 'A B A B e o resto depois');
    assert.deepEqual(ts(r), [0, 1, 2, 3, 4], 'cópia no ritmo do bloco (passo 1) e o azul empurrado de 2 para 4');
    assert.equal(r.index, 2, 'primeira cópia');
    assert.equal(r.count, 2);
    assert.ok(r.mode.duration > 4, 'o loop cresce para caber: ' + r.mode.duration);
    assert.deepEqual(validateLiveMode(r.mode), []);
});

test('duplicar vários: seleção não contígua usa a ordem dos quadros e uma só é recusada', () => {
    const r = duplicateFrames(quad('#ff0000', '#00ff00', '#0000ff'), 0, [2, 0]);
    assert.deepEqual(qs(r).slice(0, 3), ['#ff0000', '#00ff00', '#0000ff'], 'o original não muda');
    assert.deepEqual(qs(r).slice(3), ['#ff0000', '#0000ff'], 'a cópia segue a ordem do arquivo, não a do clique');
    assert.throws(() => duplicateFrames(quad('#ff0000', '#00ff00'), 0, [1]), /dois/);
    assert.throws(() => duplicateFrames(quad('#ff0000', '#00ff00'), 0, [0, 5]), /inexistente/);
});

// Intenção (preencher = interpolar): N quadros novos igualmente espaçados ENTRE os quadros, com a cor que a interpolação já
// dava naquele instante. Não muda o desenho da animação, só o transforma em quadros editáveis; o resto não se mexe no tempo.
test('preencher: insere N quadros interpolados entre os quadros e não mexe no resto', () => {
    const m = base([{t: 0, keys: {Q: '#000000'}}, {t: 2, keys: {Q: '#ff0000'}}, {t: 3, keys: {Q: '#0000ff'}}]);
    const r = fillFrames(m, 0, [0], 3, keys);
    assert.deepEqual(ts(r), [0, 0.5, 1, 1.5, 2, 3], '3 novos no meio do intervalo entre o quadro 0 e o 1');
    assert.deepEqual(qs(r), ['#000000', '#400000', '#800000', '#bf0000', '#ff0000', '#0000ff']);
    assert.equal(r.index, 1);
    assert.equal(r.count, 3);
    assert.deepEqual(validateLiveMode(r.mode), []);
    assert.deepEqual(r.selected, [1, 2, 3], 'os novos ficam selecionados');
    const tres2 = fillFrames(m, 0, [0, 1, 2], 1, keys);
    assert.deepEqual(tres2.selected.map((i) => ts(tres2)[i]), [1, 2.5], 'dois intervalos: os novos não são contíguos e a lista diz onde estão');
    const dois = fillFrames(m, 0, [0, 1], 1, keys);
    assert.deepEqual(ts(dois), [0, 1, 2, 3], 'seleção [0,1]: entra no intervalo entre eles (e só nele)');
});

test('preencher: o último quadro interpola de volta até o primeiro (fecha o loop)', () => {
    const m = base([{t: 0, keys: {Q: '#000000'}}, {t: 2, keys: {Q: '#ff0000'}}], {duration: 4});
    const r = fillFrames(m, 0, [1], 1, keys);
    assert.deepEqual(ts(r), [0, 2, 3], 'o novo fica no meio entre o último (t=2) e o fim do loop (t=4)');
    assert.equal(qs(r)[2], '#800000', 'meio caminho entre o vermelho e o preto do início');
    assert.throws(() => fillFrames(base([{t: 0, keys: {Q: '#000000'}}]), 0, [0], 2, keys), /dois/);
});

test('preencher: quantidade fora de 1 a 60 é recusada', () => {
    const m = quad('#000000', '#ffffff');
    for (const n of [0, 61, 1.5, NaN]) assert.throws(() => fillFrames(m, 0, [0], n, keys), /quantidade/, String(n));
});

// Intenção (extrapolar = série do Excel): a mudança de um quadro para o outro continua nos próximos, por canal e por tecla,
// com o mesmo passo de tempo, sem passar de 0..255. Experimental, num botão à parte.
test('extrapolar: continua a diferença entre os dois últimos selecionados', () => {
    const m = quad('#101010', '#303030', '#ffffff');
    const r = extrapolateFrames(m, 0, [0, 1], 2);
    assert.deepEqual(qs(r), ['#101010', '#303030', '#505050', '#707070', '#ffffff'], '+0x20 por quadro');
    assert.deepEqual(ts(r), [0, 1, 2, 3, 4], 'passo de 1 s e o branco empurrado de 2 para 4');
    assert.equal(r.index, 2); assert.equal(r.count, 2);
    assert.deepEqual(validateLiveMode(r.mode), []);
});

test('extrapolar: satura em 0..255 e tecla que só aparece no último fica como está', () => {
    const m = base([{t: 0, keys: {Q: '#f0f0f0'}}, {t: 1, keys: {Q: '#fafafa', W: '#123456'}}], {duration: 3});
    const r = extrapolateFrames(m, 0, [0, 1], 3);
    assert.deepEqual(r.mode.layers[0].frames.slice(2).map((f) => f.keys.Q), ['#ffffff', '#ffffff', '#ffffff'], 'satura no branco');
    assert.ok(r.mode.layers[0].frames.slice(2).every((f) => f.keys.W === '#123456'), 'sem tendência conhecida: constante');
    const desce = extrapolateFrames(quad('#303030', '#101010'), 0, [0, 1], 3);
    assert.deepEqual(qs(desce).slice(2), ['#000000', '#000000', '#000000'], 'e no zero');
    assert.throws(() => extrapolateFrames(quad('#303030', '#101010'), 0, [1], 2), /dois/);
});

// ---- preencher até igualar a maior layer ----
const layersDe = (...contagens) => ({
    format: FORMAT, version: VERSION, name: 't', fps: 30, duration: 10,
    layers: contagens.map((n, i) => ({type: 'frames', name: 'L' + i, blend: 'over', opacity: 1, interp: 'linear',
        frames: Array.from({length: n}, (_, k) => ({t: k, keys: {Q: k % 2 ? '#ffffff' : '#000000'}}))})),
});

// Intenção: "preencher" por padrão leva a layer ao tamanho da MAIOR layer (para as camadas terem o mesmo número de quadros);
// quando ela já é a maior, o preenchimento usa a quantidade N escolhida.
test('a maior layer em quadros e quanto falta para a layer escolhida alcançá-la', () => {
    assert.equal(maxFrameCount(layersDe(2, 5, 3)), 5);
    const m = layersDe(2, 5, 3);
    assert.equal(fillDeficit(m, 0), 3, 'a de 2 quadros falta 3 para 5');
    assert.equal(fillDeficit(m, 1), 0, 'a maior não falta nada');
    assert.equal(fillDeficit(m, 2), 2);
    const mista = {...m, layers: [...m.layers, {type: 'formula', name: 'f', code: 'return null;'}]};
    assert.equal(maxFrameCount(mista), 5, 'fórmula não conta quadros');
});

test('preencher até o total: distribui entre os intervalos sem passar do total pedido', () => {
    const m = layersDe(4);                                   // t = 0,1,2,3
    const um = fillFramesTo(m, 0, [0], 3, keys);
    assert.equal(um.mode.layers[0].frames.length, 7, '4 + 3');
    assert.equal(um.count, 3);
    const tres = fillFramesTo(m, 0, [0, 1, 2], 5, keys);     // 2 intervalos: 3 e 2
    assert.equal(tres.mode.layers[0].frames.length, 9, '4 + 5');
    assert.deepEqual(tres.mode.layers[0].frames.map((f) => f.t).filter((t) => t > 0 && t < 1).length, 3, 'o primeiro intervalo leva o resto da divisão');
    const poucos = fillFramesTo(m, 0, [0, 1, 2, 3], 1, keys); // 3 intervalos (e nenhum fecha o loop), 1 quadro: só o primeiro
    assert.equal(poucos.mode.layers[0].frames.length, 5);
    assert.deepEqual(validateLiveMode(tres.mode), []);
    for (const n of [0, 501, 1.5]) assert.throws(() => fillFramesTo(m, 0, [0], n, keys), /quantidade/, String(n));
});

// ---- excluir vários quadros ----
// Intenção: Excluir com vários selecionados apaga TODOS (os tempos dos que ficam não mudam) e nunca deixa a layer sem quadro.
test('excluir vários quadros: apaga os selecionados, mantém o resto no lugar e deixa ao menos um', () => {
    const m = quad('#ff0000', '#00ff00', '#0000ff', '#ffffff');       // t = 0, 1, 2, 3
    const r = deleteFrames(m, 0, [1, 2]);
    assert.deepEqual(r.mode.layers[0].frames.map((f) => f.keys.Q), ['#ff0000', '#ffffff']);
    assert.deepEqual(r.mode.layers[0].frames.map((f) => f.t), [0, 3], 'os tempos dos que ficam não mudam');
    assert.equal(r.index, 1, 'o quadro depois do apagado vira o atual (o mais próximo, sem passar do fim)');
    assert.deepEqual(validateLiveMode(r.mode), []);
    assert.equal(deleteFrames(m, 0, [3, 0]).mode.layers[0].frames.length, 2, 'a ordem do clique não importa');
    assert.equal(deleteFrames(m, 0, [2]).mode.layers[0].frames.length, 3, 'um só também');
    assert.throws(() => deleteFrames(m, 0, [0, 1, 2, 3]), /último/, 'não apaga todos');
    assert.throws(() => deleteFrames(m, 0, [9]), /inexistente/);
    assert.equal(m.layers[0].frames.length, 4, 'o original não muda');
});

// ---- igualar uma layer à maior (mesmos quadros E mesma duração) ----
const cinco = [0, 0.5, 1, 1.5, 2].map((t) => ({t, keys: {W: '#ffffff'}}));
const dupla = (extra = {}) => ({
    format: FORMAT, version: VERSION, name: 't', fps: 30, duration: 5, layers: [
        {type: 'frames', name: 'curta', blend: 'over', opacity: 1, interp: 'linear', frames: [{t: 0, keys: {Q: '#000000'}}, {t: 4, keys: {Q: '#ff0000'}}]},
        {type: 'frames', name: 'maior', blend: 'over', opacity: 1, interp: 'linear', frames: cinco},
    ], ...extra,
});

// Regressão (usuário, 2026-12-19): a layer ganhava a quantidade certa de quadros mas continuava com a duração antiga (4,17 s contra
// os 2 s da maior). Igualar tem de alinhar a grade de TEMPO: mesmos instantes, mesma duração, e a animação dela inteira cabe nela.
test('igualar: a layer ganha os mesmos quadros nos mesmos instantes da maior, com a animação esticada ou comprimida', () => {
    const r = matchLayer(dupla(), 0, keys);
    const L = r.mode.layers[0];
    assert.deepEqual(L.frames.map((f) => f.t), [0, 0.5, 1, 1.5, 2], 'a mesma grade de tempo da maior');
    assert.equal(L.frames.at(-1).t, r.mode.layers[1].frames.at(-1).t, 'e a mesma duração (último quadro)');
    assert.deepEqual(L.frames.map((f) => f.keys.Q), ['#000000', '#400000', '#800000', '#bf0000', '#ff0000'], 'o preto→vermelho de 4 s cabe nos 2 s, sem mudar o desenho');
    assert.deepEqual(r.mode.layers[1].frames, cinco, 'a maior não é tocada');
    assert.equal(r.mode.duration, 5, 'o loop do arquivo não muda');
    assert.deepEqual(r.selected, [0, 1, 2, 3, 4]);
    assert.deepEqual(validateLiveMode(r.mode), []);
});

test('igualar: layer mais curta no tempo é esticada, e quadro único vira cópias na grade', () => {
    const curtinha = dupla();
    curtinha.layers[0].frames = [{t: 0, keys: {Q: '#000000'}}, {t: 0.5, keys: {Q: '#ff0000'}}];
    const esticada = matchLayer(curtinha, 0, keys).mode.layers[0];
    assert.deepEqual(esticada.frames.map((f) => f.keys.Q), ['#000000', '#400000', '#800000', '#bf0000', '#ff0000'], '0,5 s esticados para 2 s');
    const unico = dupla();
    unico.layers[0].frames = [{t: 0, keys: {Q: '#123456'}}];
    const r = matchLayer(unico, 0, keys).mode.layers[0];
    assert.deepEqual(r.frames.map((f) => f.t), [0, 0.5, 1, 1.5, 2]);
    assert.ok(r.frames.every((f) => f.keys.Q === '#123456'), 'sem o que esticar: a cor se repete');
});

test('igualar: recusa quando a layer já é a maior (ou empata) e não mexe no original', () => {
    const m = dupla(), antes = JSON.stringify(m);
    assert.throws(() => matchLayer(m, 1, keys), /já tem/);
    const empate = dupla();
    empate.layers[0].frames = cinco.map((f) => ({t: f.t * 2, keys: {Q: '#000000'}}));
    assert.throws(() => matchLayer(empate, 0, keys), /já tem/, 'empate de quantidade: nada a igualar');
    matchLayer(m, 0, keys);
    assert.equal(JSON.stringify(m), antes);
    const comFormula = {...m, layers: [...m.layers, {type: 'formula', name: 'f', code: 'return null;'}]};
    assert.equal(matchLayer(comFormula, 0, keys).mode.layers[0].frames.length, 5, 'fórmula não conta como maior');
});

// ---- transição entre dois quadros ----
const AB = (a = '#000000', b = '#ffffff', extra = {}) => base([{t: 0, keys: {Q: a}}, {t: 4, keys: {Q: b}}], {duration: 5, ...extra});
const mid = (r) => r.mode.layers[0].frames.filter((f) => f.t > 0 && f.t < 4);
const lum = (hex) => parseInt(hex.slice(1, 3), 16);

// Intenção: cada tipo de transição é uma CURVA diferente entre o quadro inicial e o final; os números abaixo fixam o desenho de cada uma.
test('transição: linear, suave, rápida e lenta são curvas diferentes entre os dois quadros', () => {
    const curva = (type) => mid(transitionFrames(AB(), 0, [0, 1], 3, type, 0, keys)).map((f) => f.keys.Q);
    assert.deepEqual(curva('linear'), ['#404040', '#808080', '#bfbfbf'], 'reta');
    assert.deepEqual(curva('smooth'), ['#282828', '#808080', '#d7d7d7'], 'curva em S: devagar nas pontas');
    assert.deepEqual(curva('fast'), ['#707070', '#bfbfbf', '#efefef'], 'rápida: anda muito no começo e acomoda no fim');
    assert.deepEqual(curva('slow'), ['#101010', '#404040', '#8f8f8f'], 'lenta: parada no começo e acelera');
    assert.deepEqual(TRANSITIONS.map((t) => t.id), ['linear', 'smooth', 'fast', 'slow', 'cut', 'wipe', 'fade']);
});

test('transição em corte: fica no inicial até a metade e pula para o final', () => {
    assert.deepEqual(mid(transitionFrames(AB(), 0, [0, 1], 3, 'cut', 0, keys)).map((f) => f.keys.Q), ['#000000', '#ffffff', '#ffffff']);
});

test('transição de brilho: apaga o inicial até o preto e sobe o final', () => {
    const r = mid(transitionFrames(AB('#ffffff', '#ffffff'), 0, [0, 1], 3, 'fade', 0, keys)).map((f) => f.keys.Q);
    assert.deepEqual(r, ['#808080', '#000000', '#808080'], 'apaga, preto no meio, volta');
});

// Intenção: a transição em gradiente é uma VARREDURA: o quadro final toma o teclado numa direção, com uma borda suave, e no fim
// todas as teclas chegam ao final. O ângulo escolhe a direção (0° = esquerda→direita; 180° = direita→esquerda).
test('transição em gradiente: varre o teclado na direção do ângulo e todas chegam ao final', () => {
    const linha = [0, 1, 2, 3, 4].map((i) => ({id: 'k' + i, u0: i, w: 1, row: 0}));
    const m = base([{t: 0, keys: Object.fromEntries(linha.map((k) => [k.id, '#000000']))}, {t: 4, keys: Object.fromEntries(linha.map((k) => [k.id, '#ffffff']))}], {duration: 5});
    const frames = (ang) => mid(transitionFrames(m, 0, [0, 1], 3, 'wipe', ang, linha)).map((f) => linha.map((k) => lum(f.keys[k.id])));
    const dir = frames(0);
    for (const f of dir) assert.ok(f.every((v, i) => i === 0 || v <= f[i - 1]), 'esquerda já virou, direita ainda não: ' + f);
    assert.ok(dir[1][0] > dir[1][4], 'no meio a esquerda está mais adiante que a direita');
    assert.ok(dir[0][0] > 0 && dir[0][4] === 0, 'no começo só a ponta da esquerda saiu do inicial');
    const inv = frames(180);
    for (const f of inv) assert.ok(f.every((v, i) => i === 0 || v >= f[i - 1]), '180° varre da direita: ' + f);
});

test('transição: os quadros novos ficam dentro do intervalo, o resto não se mexe e fica tudo válido', () => {
    const m = base([{t: 0, keys: {Q: '#000000'}}, {t: 2, keys: {Q: '#ffffff'}}, {t: 3, keys: {Q: '#ff0000'}}]);
    const r = transitionFrames(m, 0, [0], 3, 'smooth', 0, keys);
    assert.deepEqual(r.mode.layers[0].frames.map((f) => f.t), [0, 0.5, 1, 1.5, 2, 3], 'entre o quadro 0 e o 1');
    assert.equal(r.mode.layers[0].frames[4].keys.Q, '#ffffff', 'o quadro final é o mesmo');
    assert.deepEqual(r.selected, [1, 2, 3]);
    assert.deepEqual(validateLiveMode(r.mode), []);
    const dois = transitionFrames(m, 0, [0, 1, 2], 1, 'linear', 0, keys);
    assert.deepEqual(dois.mode.layers[0].frames.map((f) => f.t), [0, 1, 2, 2.5, 3], 'seleção de 3: um quadro em cada intervalo');
});

// Intenção: o "desenho" de um quadro é o que a layer MOSTRA naquele instante (o mesmo do preview): tecla que o quadro não cita segura
// a cor que já tinha, então um quadro desenhado só com o que mudou também faz uma transição certa.
test('transição usa o que a layer mostra em cada quadro (tecla não citada segura a cor)', () => {
    const m = base([{t: 0, keys: {Q: '#000000', W: '#ff0000'}}, {t: 4, keys: {Q: '#ffffff'}}], {duration: 5});
    const r = mid(transitionFrames(m, 0, [0, 1], 1, 'linear', 0, keys))[0];
    assert.equal(r.keys.Q, '#808080');
    assert.equal(r.keys.W, '#ff0000', 'o W não mudou entre os quadros: continua vermelho, não vai a preto');
});

test('transição recusa tipo, quantidade e ângulo inválidos', () => {
    const m = AB();
    assert.throws(() => transitionFrames(m, 0, [0, 1], 3, 'voa', 0, keys), /transição/);
    for (const n of [0, 61, 1.5]) assert.throws(() => transitionFrames(m, 0, [0, 1], n, 'linear', 0, keys), /quantidade/, String(n));
    assert.throws(() => transitionFrames(m, 0, [0, 1], 3, 'wipe', NaN, keys), /ângulo/);
    assert.throws(() => transitionFrames(base([{t: 0, keys: {Q: '#000000'}}]), 0, [0], 3, 'linear', 0, keys), /dois/);
});
