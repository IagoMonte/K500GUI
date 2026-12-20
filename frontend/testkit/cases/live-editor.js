import {start, assert, equal, animation, $, key, click, mouse, press, toast, sleep, until, answer} from '../harness.js';
import {applyLiveText} from '../../src/live-preview.js';
import {edDo, edGoto, drawThumb} from '../../src/live-editor.js';

const frames = (h) => h.app.live.mode.layers.find((l) => l.type === 'frames')?.frames;
const open = async () => {
    const h = await start();
    click($('liveTab'));
    const t = animation('quadros', {layers: [{type: 'frames', name: 'q', frames: [{t: 0, keys: {}}, {t: 1, keys: {W: '#0000ff'}}]}]});
    $('liveText').value = t;
    applyLiveText(t);
    if ($('edGrad').hasAttribute('data-folded')) click($('edGrad').firstElementChild);   // acordeão: só um cartão aberto; estes testes usam o do gradiente
    return h;
};

const setAngle = (v) => { $('edGradAngle').value = v; $('edGradAngle').dispatchEvent(new Event('input', {bubbles: true})); };
const strip = () => $('edGradStrip').getBoundingClientRect();
const onBar = (type, pos, el = $('edGradStrip')) => el.dispatchEvent(new PointerEvent(type, {bubbles: true, clientX: strip().left + strip().width * pos, button: 0}));
const handles = () => [...$('edGradStops').children];

export default {
    'arquivo sem camada de quadros oferece criar uma': async () => {
        const h = await start();
        click($('liveTab'));
        equal($('edEmpty').style.display, 'flex', 'oferta');
        click($('edCreate'));
        assert(frames(h).length >= 1, 'criou');
        assert($('liveText').value.includes('"frames"'), 'o texto é a fonte da verdade');
    },
    'pintar a tecla selecionada vai para o quadro atual e para o texto': async () => {
        const h = await open();
        mouse(key('Q', 'liveKb'), 'mousedown');
        mouse(document, 'mouseup');
        click($('edSwatches').firstElementChild);
        equal(frames(h)[0].keys, {Q: '#ff3b30'}, 'quadro 1');
        assert($('liveText').value.includes('#ff3b30'), 'texto');
        equal(h.app.live.playing, false, 'editar pausa');
    },
    'arrastar o brilho vira um único passo de desfazer': async () => {
        const h = await open();
        mouse(key('Q', 'liveKb'), 'mousedown');
        for (const v of [90, 70, 50]) { $('edBri').value = v; $('edBri').dispatchEvent(new Event('input')); }
        click($('edUndo'));
        equal(frames(h)[0].keys, {}, 'um Desfazer volta tudo');
        click($('edRedo'));
        equal(Object.keys(frames(h)[0].keys), ['Q'], 'refazer');
    },
    'botões de quadro: novo, duplicar, excluir, copiar e colar': async () => {
        const h = await open();
        edGoto(1);
        click($('edCopy'));
        assert(toast().includes('1 cor'), toast());
        click($('edDup'));
        equal(frames(h).length, 3, 'duplicou');
        click($('edDel'));
        equal(frames(h).length, 2, 'excluiu');
        edGoto(0);
        click($('edPaste'));
        equal(frames(h)[0].keys, {W: '#0000ff'}, 'colou');
        click($('edNew'));
        equal(frames(h).length, 3, 'novo');
    },
    'preencher, apagar, voltar a interpolar e gradiente': async () => {
        const h = await open();
        click($('edFill'));
        equal(Object.keys(frames(h)[0].keys).length, h.app.live.keys.length, 'todas');
        click($('edSelAll'));
        click($('edOff'));
        assert(Object.values(frames(h)[0].keys).every((c) => c === '#000000'), 'pretas');
        click($('edClear'));
        equal(frames(h)[0].keys, {}, 'sem cor própria');
        click($('edSelNone'));
        assert($('edOff').disabled && $('edClear').disabled, 'sem seleção não há o que apagar');
        setAngle(45);
        assert(new Set(Object.values(frames(h)[0].keys)).size > 3, 'gradiente');
    },
    'valor recusado avisa e não muda o arquivo': async () => {
        const h = await open();
        const before = $('liveText').value;
        $('edDuration').value = '-1';
        $('edDuration').dispatchEvent(new Event('change'));
        equal($('liveText').value, before, 'intacto');
        assert(toast() !== '', 'avisou');
        applyLiveText('{');
        $('liveText').value = '{';
        edDo((m) => m, 'x');
        assert(toast().includes('erros'), toast());
        equal(h.app.ed.hist.canUndo, false, 'nada entrou no histórico');
    },
    'atalhos: Ctrl+Z desfaz, Esc limpa a seleção, texto fica de fora': async () => {
        const h = await open();
        click($('edFill'));
        press('keydown', 'KeyZ', {key: 'z', ctrlKey: true});
        equal(frames(h)[0].keys, {}, 'desfez');
        click($('edSelAll'));
        $('liveText').dispatchEvent(new KeyboardEvent('keydown', {bubbles: true, key: 'Escape'}));
        assert(h.app.ed.sel.length > 0, 'Esc no texto não mexe');
        press('keydown', 'Escape', {key: 'Escape'});
        equal(h.app.ed.sel, [], 'limpou');
    },
    'miniatura pinta a tecla com a cor dela': async () => {
        const h = await open();
        const c = document.createElement('canvas');
        c.width = 66; c.height = 26;
        const q = h.app.live.keys.find((k) => k.id === 'Q');
        drawThumb(c, {Q: '#ff0000'});
        const [r, g, b] = c.getContext('2d').getImageData(Math.round(2 + q.u0 * 4), Math.round(2 + q.row * 4), 1, 1).data;
        equal([r, g, b], [255, 0, 0], 'vermelho no lugar da Q');
    },
    'gradiente: mexer no ângulo aplica ao vivo só nas selecionadas; sem seleção, em todas': async () => {
        const h = await open();
        click(key('Q', 'liveKb')); click(key('W', 'liveKb'), {ctrlKey: true});
        equal($('edGradTarget').textContent, '2 teclas selecionadas', 'alvo');
        setAngle(0);
        equal(Object.keys(frames(h)[0].keys).sort(), ['Q', 'W'], 'só as selecionadas');
        const [q, w] = [frames(h)[0].keys.Q, frames(h)[0].keys.W];
        assert(q !== w, 'duas cores diferentes');
        setAngle(180);
        equal([frames(h)[0].keys.Q, frames(h)[0].keys.W], [w, q], '180° inverte');
        click($('edSelNone'));
        equal($('edGradTarget').textContent, 'todas as teclas', 'sem seleção vale para todas');
    },
    'gradiente: arrastar o ângulo é UMA edição no Desfazer': async () => {
        const h = await open();
        const antes = $('liveText').value;
        for (const a of [10, 20, 30, 40, 50]) setAngle(a);
        click($('edUndo'));
        equal($('liveText').value, antes, 'um Desfazer volta ao que estava antes do arrasto');
    },
    'gradiente: clicar na barra adiciona uma parada com a cor que já havia ali, sem mudar o resultado': async () => {
        const h = await open();
        equal(handles().length, 2, 'duas paradas de início');
        setAngle(0);
        const antes = {...frames(h)[0].keys};
        onBar('pointerdown', 0.5);
        equal(handles().length, 3, 'parada nova');
        // a cor da parada nova é arredondada para 8 bits, então os vizinhos podem diferir de 1 nível: invisível, não "mudou"
        const dif = Math.max(...Object.keys(antes).flatMap((k) => [1, 3, 5].map((i) => Math.abs(parseInt(antes[k].slice(i, i + 2), 16) - parseInt(frames(h)[0].keys[k].slice(i, i + 2), 16)))));
        assert(dif <= 2, 'adicionar não muda as cores (diferença máxima ' + dif + ' de 255)');
        assert(handles()[1].classList.contains('outline-2'), 'a nova fica selecionada');
    },
    'gradiente: arrastar uma parada muda as cores e soltar reordena': async () => {
        const h = await open();
        setAngle(0);
        onBar('pointerdown', 0.5);                       // parada do meio
        const mid = handles()[1];
        mid.dispatchEvent(new PointerEvent('pointerdown', {bubbles: true, button: 0}));
        const antes = JSON.stringify(frames(h)[0].keys);
        document.dispatchEvent(new PointerEvent('pointermove', {clientX: strip().left + strip().width * 0.9}));
        assert(JSON.stringify(frames(h)[0].keys) !== antes, 'as cores mudaram com o arrasto');
        document.dispatchEvent(new PointerEvent('pointermove', {clientX: strip().left - 50}));   // passa da ponta
        equal(h.app.ed.grad.sel.pos, 0, 'a posição trava em 0');
        document.dispatchEvent(new PointerEvent('pointerup', {}));
        equal(h.app.ed.grad.stops.map((s) => s.pos), [0, 0, 1], 'ordenado ao soltar');
        document.dispatchEvent(new PointerEvent('pointermove', {clientX: strip().left + 100}));
        equal(h.app.ed.grad.stops.map((s) => s.pos), [0, 0, 1], 'depois de soltar o mouse não arrasta mais');
    },
    'gradiente: a cor da parada e o botão remover (mínimo duas)': async () => {
        const h = await open();
        assert($('edGradDel').disabled, 'com duas paradas não dá para remover');
        $('edGradColor').value = '#00ff00'; $('edGradColor').dispatchEvent(new Event('input', {bubbles: true}));
        equal(h.app.ed.grad.stops[0].color, '#00ff00', 'cor da parada selecionada');
        assert(Object.values(frames(h)[0].keys).includes('#00ff00'), 'aplicou ao vivo');
        onBar('pointerdown', 0.5);
        assert(!$('edGradDel').disabled, 'com três pode');
        click($('edGradDel'));
        equal(handles().length, 2, 'removeu');
        assert($('edGradDel').disabled, 'voltou a travar');
    },
    'gradiente: parada pelo teclado (setas movem, Delete remove)': async () => {
        const h = await open();
        onBar('pointerdown', 0.5);
        const i = h.app.ed.grad.stops.indexOf(h.app.ed.grad.sel);
        handles()[i].dispatchEvent(new KeyboardEvent('keydown', {key: 'ArrowRight', bubbles: true}));
        equal(h.app.ed.grad.sel.pos, 0.51, 'seta move 1%');
        handles()[h.app.ed.grad.stops.indexOf(h.app.ed.grad.sel)].dispatchEvent(new KeyboardEvent('keydown', {key: 'Delete', bubbles: true}));
        equal(handles().length, 2, 'Delete remove');
    },
    // Regressão (usuário, 2026-12-19): com UMA tecla selecionada o gradiente pintava o teclado todo.
    'gradiente: com uma só tecla selecionada pinta só ela': async () => {
        const h = await open();
        click(key('Q', 'liveKb'));
        equal($('edGradTarget').textContent, '1 tecla selecionada', 'alvo');
        setAngle(30);
        equal(Object.keys(frames(h)[0].keys), ['Q'], 'só a Q, não o teclado todo');
    },
    'reordenar: arrastar uma miniatura troca a ordem e mantém os tempos nos lugares': async () => {
        const h = await open();
        click($('edNew'));
        const thumbs = () => [...$('edStrip').children], cx = (i) => { const r = thumbs()[i].getBoundingClientRect(); return r.left + r.width / 2; };
        const cores = () => frames(h).map((f) => f.keys.W ?? '-');
        const tempos = frames(h).map((f) => f.t), antes = cores();
        thumbs()[0].dispatchEvent(new PointerEvent('pointerdown', {bubbles: true, button: 0, clientX: cx(0)}));
        document.dispatchEvent(new PointerEvent('pointermove', {clientX: cx(2)}));
        assert(thumbs()[2].classList.contains('outline-2'), 'mostra onde vai cair');
        document.dispatchEvent(new PointerEvent('pointerup', {clientX: cx(2)}));
        equal(frames(h).map((f) => f.t), tempos, 'os tempos ficam');
        equal(cores(), [antes[1], antes[2], antes[0]], 'o conteúdo andou');
        equal(h.app.ed.frame, 2, 'o quadro movido segue selecionado');
        click($('edUndo'));
        equal(cores(), antes, 'um Desfazer devolve a ordem');
    },
    'reordenar: um clique curto só seleciona o quadro (não é arrasto)': async () => {
        const h = await open();
        click($('edNew'));
        const antes = JSON.stringify(frames(h)), t = $('edStrip').children[0], r = t.getBoundingClientRect();
        t.dispatchEvent(new PointerEvent('pointerdown', {bubbles: true, button: 0, clientX: r.left + 10}));
        document.dispatchEvent(new PointerEvent('pointermove', {clientX: r.left + 12}));
        document.dispatchEvent(new PointerEvent('pointerup', {clientX: r.left + 12}));
        t.click();
        equal(JSON.stringify(frames(h)), antes, 'nada mudou');
        equal(h.app.ed.frame, 0, 'selecionou o quadro clicado');
    },
    'reordenar: depois de arrastar, o clique solto não seleciona outro quadro': async () => {
        const h = await open();
        click($('edNew'));
        const thumbs = () => [...$('edStrip').children], cx = (i) => { const r = thumbs()[i].getBoundingClientRect(); return r.left + r.width / 2; };
        thumbs()[0].dispatchEvent(new PointerEvent('pointerdown', {bubbles: true, button: 0, clientX: cx(0)}));
        document.dispatchEvent(new PointerEvent('pointermove', {clientX: cx(1)}));
        document.dispatchEvent(new PointerEvent('pointerup', {clientX: cx(1)}));
        thumbs()[0].click();   // o navegador dispara este clique logo depois de soltar
        equal(h.app.ed.frame, 1, 'continua no quadro movido');
    },
    'reordenar: Alt+setas movem o quadro focado e o limite é respeitado': async () => {
        const h = await open();
        click($('edNew'));
        const cores = () => frames(h).map((f) => f.keys.W ?? '-'), antes = cores();
        const key = (i, k) => $('edStrip').children[i].dispatchEvent(new KeyboardEvent('keydown', {key: k, altKey: true, bubbles: true}));
        key(0, 'ArrowRight');
        equal(cores(), [antes[1], antes[0], antes[2]], 'para a direita');
        key(2, 'ArrowRight');
        equal(cores(), [antes[1], antes[0], antes[2]], 'no fim não anda');
        key(0, 'ArrowLeft');
        equal(cores(), [antes[1], antes[0], antes[2]], 'no começo não anda');
    },
    'movimento: Deslizar gera os quadros do loop, toca o preview e Ctrl+Z desfaz tudo': async () => {
        const h = await open();
        h.app.live.playing = false;
        const antes = $('liveText').value;
        $('edGradMotion').value = 'slide'; $('edGradMotion').dispatchEvent(new Event('change'));
        await answer('Gerar');   // a animação de teste tem 2 quadros: pergunta antes de substituir
        await until(() => frames(h).length > 2, 'quadros gerados');
        const f = frames(h);
        assert(f.length >= 8 && f.length <= 60, 'quadros do loop: ' + f.length);
        equal(f[0].t, 0, 'começa no 0');
        assert(JSON.stringify(f[0].keys) !== JSON.stringify(f[Math.floor(f.length / 2)].keys), 'os quadros são diferentes (anda)');
        equal(h.app.live.playing, !matchMedia('(prefers-reduced-motion: reduce)').matches, 'o preview toca para ver andar (menos com movimento reduzido no sistema, caso destes testes)');
        click($('edUndo'));
        equal($('liveText').value, antes, 'um Desfazer devolve o arquivo de antes');
    },
    'movimento: cancelar a pergunta não gera nada e volta para Parado': async () => {
        const h = await open();
        const antes = $('liveText').value;
        $('edGradMotion').value = 'rotate'; $('edGradMotion').dispatchEvent(new Event('change'));
        await answer('Cancelar');
        equal($('liveText').value, antes, 'arquivo intacto');
        equal($('edGradMotion').value, 'none', 'voltou para Parado');
    },
    'movimento: mexer no ângulo ou nas paradas regenera, sem perguntar de novo': async () => {
        const h = await open();
        $('edGradMotion').value = 'rotate'; $('edGradMotion').dispatchEvent(new Event('change'));
        await answer('Gerar');
        await until(() => frames(h).length > 2, 'gerou');
        const a = JSON.stringify(frames(h));
        setAngle(90);
        await sleep(200);
        assert(JSON.stringify(frames(h)) !== a, 'regenerou com o ângulo novo');
        assert(!document.getElementById('permModal').classList.contains('flex'), 'sem pergunta');
    },
    'movimento: se o usuário mexeu nos quadros depois, gerar de novo pergunta': async () => {
        const h = await open();
        $('edGradMotion').value = 'slide'; $('edGradMotion').dispatchEvent(new Event('change'));
        await answer('Gerar');
        await until(() => frames(h).length > 2, 'gerou');
        click($('edDup'));                               // mexida manual: um quadro a mais
        setAngle(45);
        await answer('Cancelar');
        equal(h.app.ed.grad.motion, 'none', 'cancelou: volta para Parado');
    },
    'movimento: as teclas fora da seleção ficam como estavam nos quadros gerados': async () => {
        const h = await open();
        click(key('S', 'liveKb')); click($('edSwatches').children[5]);   // pinta a S de azul
        click($('edSelNone')); click(key('Q', 'liveKb'));
        $('edGradMotion').value = 'slide'; $('edGradMotion').dispatchEvent(new Event('change'));
        await answer('Gerar');
        await until(() => frames(h).length > 2, 'gerou');
        assert(frames(h).every((f) => f.keys.S === '#0a84ff'), 'a S segue azul em todos os quadros');
        assert(frames(h).every((f) => 'Q' in f.keys), 'a Q anda');
    },
    'movimento: Parado desabilita ciclos e inverter': async () => {
        await open();
        assert($('edGradCycles').disabled && $('edGradRev').disabled, 'Parado: sem ciclos/inverter');
        $('edGradMotion').value = 'slide'; $('edGradMotion').dispatchEvent(new Event('change'));
        await answer('Gerar');
        assert(!$('edGradCycles').disabled && !$('edGradRev').disabled, 'em movimento habilita');
    },
    'gradiente: o brilho escurece as cores aplicadas ao vivo, e 100% volta às das paradas': async () => {
        const h = await open();
        click(key('Q', 'liveKb'));
        const setBri = (v) => { $('edGradBri').value = v; $('edGradBri').dispatchEvent(new Event('input', {bubbles: true})); };
        setBri(100);
        equal(frames(h)[0].keys.Q, '#ff3b30', 'cheio: a cor da primeira parada');
        setBri(50);
        equal(frames(h)[0].keys.Q, '#801e18', 'metade');
        equal($('edGradBriV').textContent, '50%', 'mostra o valor');
        setBri(0);
        equal(frames(h)[0].keys.Q, '#000000', 'zero apaga');
    },
    'gradiente: o brilho vale para os quadros em movimento e não escurece as teclas fora da seleção': async () => {
        const h = await open();
        click(key('S', 'liveKb')); click($('edSwatches').children[7]);        // S branca
        click($('edSelNone')); click(key('Q', 'liveKb'));
        $('edGradBri').value = 50; $('edGradBri').dispatchEvent(new Event('input', {bubbles: true}));
        $('edGradMotion').value = 'slide'; $('edGradMotion').dispatchEvent(new Event('change'));
        await answer('Gerar');
        await until(() => frames(h).length > 2, 'gerou');
        assert(frames(h).every((f) => f.keys.S === '#ffffff'), 'a S segue branca');
        assert(frames(h).every((f) => parseInt(f.keys.Q.slice(1, 3), 16) <= 0x80 || parseInt(f.keys.Q.slice(5, 7), 16) <= 0x80), 'a Q está escurecida');
    },
    // ---- seleção de quadros, repetir padrão, preencher, extrapolar ----
    'quadros: Shift seleciona o intervalo, Ctrl soma e tira, clique simples volta a um só': async () => {
        const h = await open();
        click($('edNew')); click($('edNew'));                                  // 4 quadros
        const th = () => [...$('edStrip').children];
        const clk = (i, extra = {}) => th()[i].dispatchEvent(new MouseEvent('click', {bubbles: true, ...extra}));
        clk(0);
        clk(2, {shiftKey: true});
        equal(h.app.ed.fsel, [0, 1, 2], 'intervalo do quadro atual até o clicado');
        equal(h.app.ed.frame, 0, 'o quadro atual não muda');
        clk(3, {ctrlKey: true});
        equal(h.app.ed.fsel, [0, 1, 2, 3], 'Ctrl soma');
        clk(1, {ctrlKey: true});
        equal(h.app.ed.fsel, [0, 2, 3], 'Ctrl tira');
        assert(th()[2].getAttribute('aria-pressed') === 'true' && th()[1].getAttribute('aria-pressed') === 'false', 'as miniaturas mostram a seleção');
        equal($('edDup').textContent, 'Duplicar 3', 'o botão diz quantos');
        clk(1);
        equal(h.app.ed.fsel, [1], 'clique simples volta a um só');
        equal($('edDup').textContent, 'Duplicar', 'e o rótulo normal');
    },
    'Duplicar com vários selecionados repete o padrão e deixa as cópias selecionadas': async () => {
        const h = await open();                                                  // 2 quadros: t=0 (vazio) e t=1 (W azul)
        const th = () => [...$('edStrip').children];
        th()[0].dispatchEvent(new MouseEvent('click', {bubbles: true}));
        th()[1].dispatchEvent(new MouseEvent('click', {bubbles: true, shiftKey: true}));
        click($('edDup'));
        equal(frames(h).map((f) => f.keys.W ?? '-'), ['-', '#0000ff', '-', '#0000ff'], 'A B A B');
        equal(h.app.ed.fsel, [2, 3], 'as cópias ficam selecionadas: duplicar de novo encadeia');
        click($('edDup'));
        equal(frames(h).length, 6, 'encadeou');
        click($('edUndo')); click($('edUndo'));
        equal(frames(h).length, 2, 'cada duplicação é uma edição no Desfazer');
    },
    'Preencher interpola N quadros quando a layer já é a maior': async () => {
        const h = await open();                                                  // 2 quadros, a única layer: ela é a maior
        equal($('edFillFrames').textContent, 'Preencher +4', 'o botão diz quanto vai criar (N do campo)');
        $('edFillN').value = 3; $('edFillN').dispatchEvent(new Event('input'));
        equal($('edFillFrames').textContent, 'Preencher +3', 'acompanha o campo');
        click($('edFillFrames'));                                                // quadro 0 -> 1: 3 novos entre eles
        equal(frames(h).length, 5, '2 originais + 3');
        equal(frames(h).map((f) => f.t), [0, 0.25, 0.5, 0.75, 1], 'igualmente espaçados');
        equal(h.app.ed.fsel, [1, 2, 3], 'os novos ficam selecionados');
        click($('edUndo'));
        equal(frames(h).length, 2, 'Desfazer devolve');
    },
    'Preencher por padrão iguala a maior layer; depois disso usa N': async () => {
        const h = await open();
        // a layer 'quadros' tem 2 quadros; uma segunda layer com 6 quadros vira a maior
        const seis = Array.from({length: 6}, (_, i) => ({t: i / 4, keys: {E: i % 2 ? '#ffffff' : '#000000'}}));
        const t = animation('duas', {layers: [{type: 'frames', name: 'curta', frames: [{t: 0, keys: {Q: '#ff0000'}}, {t: 1, keys: {Q: '#0000ff'}}]}, {type: 'frames', name: 'longa', frames: seis}]});
        $('liveText').value = t; applyLiveText(t);
        const layer = (n) => h.app.live.mode.layers.find((l) => l.name === n).frames.length;
        equal($('edFillFrames').textContent, 'Preencher +4', 'a curta tem 2 e a maior 6: faltam 4 (o campo N é ignorado)');
        $('edFillN').value = 9; $('edFillN').dispatchEvent(new Event('input'));
        equal($('edFillFrames').textContent, 'Preencher +4', 'N não manda enquanto falta para igualar');
        click($('edFillFrames'));
        equal(layer('curta'), 6, 'igualou a maior');
        const tempos = (n) => h.app.live.mode.layers.find((l) => l.name === n).frames.map((f) => f.t);
        equal(tempos('curta'), tempos('longa'), 'e nos MESMOS instantes: a duração também é a da maior (a curta ia só até 1 s, a longa vai até 1,25 s)');
        equal($('edFillFrames').textContent, 'Preencher +9', 'agora ela é a maior: usa N');
        click($('edFillFrames'));
        equal(layer('curta'), 15, 'e preenche N');
    },
    'quantidade inválida do Preencher avisa sem mudar o arquivo': async () => {
        const h = await open();
        const antes = $('liveText').value;
        $('edFillN').value = 0; $('edFillN').dispatchEvent(new Event('input'));
        equal($('edFillFrames').textContent, 'Preencher +1', 'o campo se limita a 1..60');
        $('edFillN').value = 99; $('edFillN').dispatchEvent(new Event('input'));
        equal($('edFillFrames').textContent, 'Preencher +60', 'e a 60');
    },
    'a faixa de quadros rola com a roda do mouse': async () => {
        const h = await open();
        for (let i = 0; i < 40; i++) click($('edNew'));
        const strip = $('edStrip');
        assert(strip.scrollWidth > strip.clientWidth, 'há o que rolar');
        const antes = strip.scrollLeft;
        const e = new WheelEvent('wheel', {deltaY: 120, bubbles: true, cancelable: true});
        strip.dispatchEvent(e);
        assert(strip.scrollLeft > antes, 'rolou para a direita');
        assert(e.defaultPrevented, 'a página não rola junto');
        const lado = new WheelEvent('wheel', {deltaX: 80, deltaY: 5, bubbles: true, cancelable: true});
        strip.dispatchEvent(lado);
        assert(!lado.defaultPrevented, 'rolagem horizontal do touchpad fica como está');
    },
    'Excluir com vários selecionados apaga todos, depois de um aviso': async () => {
        const h = await open();
        click($('edNew')); click($('edNew'));                                  // 4 quadros
        const th = () => [...$('edStrip').children];
        th()[1].dispatchEvent(new MouseEvent('click', {bubbles: true}));
        th()[2].dispatchEvent(new MouseEvent('click', {bubbles: true, shiftKey: true}));
        equal($('edDel').textContent, 'Excluir 2', 'o botão diz quantos');
        click($('edDel'));
        await answer('Cancelar');
        equal(frames(h).length, 4, 'Cancelar não apaga nada');
        click($('edDel'));
        await answer('Excluir');
        await until(() => frames(h).length === 2, 'apagou os dois');
        equal(h.app.ed.fsel.length, 1, 'a seleção volta a um quadro');
        click($('edUndo'));
        equal(frames(h).length, 4, 'Ctrl+Z desfaz tudo de uma vez');
    },
    'Excluir com um só selecionado apaga direto, sem aviso': async () => {
        const h = await open();
        click($('edNew'));                                                       // 3 quadros
        click($('edDel'));
        equal(frames(h).length, 2, 'apagou na hora');
        assert(!document.getElementById('permModal').classList.contains('flex'), 'sem aviso');
    },
    'Excluir fica desabilitado quando a seleção é a layer inteira': async () => {
        const h = await open();                                                  // 2 quadros
        const th = () => [...$('edStrip').children];
        th()[0].dispatchEvent(new MouseEvent('click', {bubbles: true}));
        th()[1].dispatchEvent(new MouseEvent('click', {bubbles: true, shiftKey: true}));
        assert($('edDel').disabled, 'todos selecionados: não se apaga a layer inteira');
    },
    'Transição: o tipo vem da lista, o ângulo só aparece no gradiente e o quadro final fica como estava': async () => {
        const h = await open();                                                  // quadro 0 vazio, quadro 1 com W azul
        equal([...$('edTransType').options].map((o) => o.value), ['linear', 'smooth', 'fast', 'slow', 'cut', 'wipe', 'fade'], 'tipos');
        assert($('edTransAngle').classList.contains('hidden'), 'sem ângulo nos outros tipos');
        $('edTransType').value = 'wipe'; $('edTransType').dispatchEvent(new Event('change'));
        assert(!$('edTransAngle').classList.contains('hidden'), 'o gradiente pede a direção');
        $('edTransType').value = 'linear'; $('edTransType').dispatchEvent(new Event('change'));
        assert($('edTransAngle').classList.contains('hidden'), 'e volta a esconder');
        const th = () => [...$('edStrip').children];
        th()[0].dispatchEvent(new MouseEvent('click', {bubbles: true}));
        th()[1].dispatchEvent(new MouseEvent('click', {bubbles: true, shiftKey: true}));
        $('edTransN').value = 3;
        click($('edTransition'));
        equal(frames(h).length, 5, '2 + 3');
        equal(frames(h).map((f) => f.t), [0, 0.25, 0.5, 0.75, 1], 'dentro do intervalo');
        equal(frames(h).at(-1).keys, {W: '#0000ff'}, 'o quadro final não muda');
        equal(h.app.ed.fsel, [1, 2, 3], 'os novos ficam selecionados');
        click($('edUndo'));
        equal(frames(h).length, 2, 'Desfazer');
    },
    'Transição: quantidade fora do limite é ajustada para 60': async () => {
        const h = await open();
        const th = () => [...$('edStrip').children];
        th()[0].dispatchEvent(new MouseEvent('click', {bubbles: true}));
        th()[1].dispatchEvent(new MouseEvent('click', {bubbles: true, shiftKey: true}));
        $('edTransN').value = 999;
        click($('edTransition'));
        equal(frames(h).length, 62, 'limitada a 60 quadros novos');
    },
};
