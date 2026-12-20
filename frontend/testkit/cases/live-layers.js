import {start, assert, equal, animation, $, key, click, sleep, until, toast} from '../harness.js';
import {applyLiveText} from '../../src/live-preview.js';

// Pilha de teste: fundo (quadros, embaixo) · brilho (fórmula) · topo (quadros, em cima).
const pilha = () => animation('pilha', {layers: [
    {type: 'frames', name: 'fundo', frames: [{t: 0, keys: {Q: '#ff0000'}}]},
    {type: 'formula', name: 'brilho', blend: 'add', opacity: 0.5, code: 'return null;'},
    {type: 'frames', name: 'topo', frames: [{t: 0, keys: {W: '#00ff00'}}]},
]});
const open = async () => {
    const h = await start();
    click($('liveTab'));
    $('liveText').value = pilha(); applyLiveText(pilha());
    await sleep(30);
    return h;
};
const mode = () => JSON.parse($('liveText').value);
const rows = () => [...$('edLayerList').children];
const names = () => rows().map((r) => r.querySelector('[data-name]').textContent);
const row = (name) => rows().find((r) => r.querySelector('[data-name]')?.textContent === name);
const pick = (name) => click(row(name));
const cx = (el) => { const r = el.getBoundingClientRect(); return {x: r.left + r.width / 2, y: r.top + r.height / 2}; };
const sel = (h) => [...h.app.ed.sel].sort();

export default {
    'a lista mostra a pilha de cima para baixo e marca a layer em edição': async () => {
        const h = await open();
        equal(names(), ['topo', 'brilho', 'fundo'], 'a de cima do arquivo (a última) é a primeira da lista');
        equal(rows().map((r) => r.getAttribute('aria-current')), ['false', 'false', 'true'], 'abre na primeira layer de quadros (o fundo, a última da lista)');
        equal(h.app.ed.layerName, 'fundo', 'o editor começa na primeira de quadros');
    },
    'cada layer lembra a sua seleção de teclas': async () => {
        const h = await open();
        click(key('Q', 'liveKb')); click(key('E', 'liveKb'), {ctrlKey: true});
        equal(sel(h), ['E', 'Q'], 'seleção da layer fundo');
        pick('topo');
        equal(h.app.ed.layerName, 'topo', 'trocou');
        equal(sel(h), [], 'a topo começa sem seleção');
        click(key('W', 'liveKb'));
        equal(sel(h), ['W'], 'seleção da topo');
        pick('fundo');
        equal(sel(h), ['E', 'Q'], 'voltar ao fundo devolve a seleção dele');
        pick('topo');
        equal(sel(h), ['W'], 'e a topo também');
    },
    'cada layer lembra o quadro aberto e pinta na layer escolhida': async () => {
        const h = await open();
        pick('topo');
        click(key('S', 'liveKb'));
        click($('edSwatches').children[5]);            // pinta a S de azul na layer topo
        const topo = mode().layers.find((l) => l.name === 'topo').frames[0].keys, fundo = mode().layers.find((l) => l.name === 'fundo').frames[0].keys;
        equal(topo.S, '#0a84ff', 'pintou na topo');
        assert(!('S' in fundo), 'o fundo não foi tocado');
    },
    'layer de fórmula: ferramentas de cor somem, pintar avisa e a seleção é lembrada': async () => {
        const h = await open();
        pick('brilho');
        equal($('edColor').style.display, 'none', 'sem cartão de cor');
        equal($('edGrad').style.display, 'none', 'sem gradiente');
        assert($('edEmptyMsg').textContent.includes('fórmula'), 'explica');
        pick('fundo');
        equal($('edColor').style.display, '', 'volta nas layers de quadros');
    },
    'olho: oculta a layer no arquivo, sem apagar nada, e mostrar tira o campo': async () => {
        const h = await open();
        click(row('topo').querySelector('[data-eye]'));
        equal(mode().layers.find((l) => l.name === 'topo').hidden, true, 'hidden no arquivo');
        equal(mode().layers.find((l) => l.name === 'topo').frames[0].keys, {W: '#00ff00'}, 'o conteúdo continua lá');
        assert(row('topo').querySelector('[data-name]').classList.contains('line-through'), 'riscada na lista');
        click(row('topo').querySelector('[data-eye]'));
        assert(!('hidden' in mode().layers.find((l) => l.name === 'topo')), 'mostrar tira o campo');
        click($('edUndo'));
        equal(mode().layers.find((l) => l.name === 'topo').hidden, true, 'Desfazer volta a ocultar');
    },
    'solo: o preview mostra só a layer, o arquivo não muda e clicar de novo tira': async () => {
        const h = await open();
        const antes = $('liveText').value;
        click(row('fundo').querySelector('[data-solo]'));
        equal(h.app.live.solo, 'fundo', 'solo');
        equal($('liveText').value, antes, 'o arquivo não muda');
        assert($('edLayerSolo').textContent.includes('fundo'), 'aviso no cabeçalho');
        await until(() => h.app.renderers.previewer.calls.some((c) => c.mode?.layers?.find((l) => l.name === 'topo')?.hidden === true), 'preview recebe as outras ocultas');
        const last = h.app.renderers.previewer.calls.filter((c) => c.mode).at(-1).mode;
        equal(last.layers.map((l) => !!l.hidden), [false, true, true], 'só o fundo aparece');
        click(row('fundo').querySelector('[data-solo]'));
        equal(h.app.live.solo, '', 'saiu do solo');
    },
    'opacidade e blend (inspetor › Layer): editam a layer escolhida e arrastar o slider é UMA edição': async () => {
        const h = await open();
        pick('topo');
        const antes = $('liveText').value, op = $('edPropOpacity');
        equal($('edPropTitle').textContent, 'topo', 'o inspetor mostra a layer escolhida');
        for (const v of [80, 60, 40]) { op.value = v; op.dispatchEvent(new Event('input', {bubbles: true})); }
        equal(mode().layers.find((l) => l.name === 'topo').opacity, 0.4, 'opacidade no arquivo');
        equal($('edPropOpv').textContent, '40%', 'mostra o valor');
        click($('edUndo'));
        equal($('liveText').value, antes, 'um Desfazer volta ao antes do arrasto');
        const bl = $('edPropBlend');
        bl.value = 'add'; bl.dispatchEvent(new Event('change', {bubbles: true}));
        equal(mode().layers.find((l) => l.name === 'topo').blend, 'add', 'blend');
        pick('fundo');
        equal($('edPropBlend').value, 'over', 'ao trocar de layer o inspetor mostra a dela');
    },
    'inspetor › Layer: renomear pelo campo, tipo e layer de fórmula sem interpolação': async () => {
        const h = await open();
        pick('brilho');
        equal($('edPropType').textContent, 'fórmula (ƒ)', 'tipo');
        assert($('edInterp').disabled, 'fórmula não tem interpolação');
        equal($('edPropBlend').value, 'add', 'blend da fórmula');
        const nm = $('edPropName');
        nm.value = 'Luz'; nm.dispatchEvent(new Event('change', {bubbles: true}));
        equal(names(), ['topo', 'Luz', 'fundo'], 'renomeou');
        equal($('edPropTitle').textContent, 'Luz', 'e o inspetor acompanha');
        nm.value = 'topo'; nm.dispatchEvent(new Event('change', {bubbles: true}));
        assert(toast().includes('já existe'), toast());
        equal($('edPropName').value, 'Luz', 'nome repetido volta ao que era');
        pick('fundo');
        assert(!$('edInterp').disabled, 'layer de quadros tem interpolação');
    },
    'propriedades do arquivo: nome do modo e fps, com valor inválido recusado': async () => {
        const h = await open();
        const nome = $('edModeName'), fps = $('edModeFps');
        equal([nome.value, +fps.value], ['pilha', 30], 'mostra o que o arquivo tem');
        nome.value = 'Meu modo'; nome.dispatchEvent(new Event('change'));
        equal(mode().name, 'Meu modo', 'nome do modo');
        fps.value = 24; fps.dispatchEvent(new Event('change'));
        equal(mode().fps, 24, 'fps');
        fps.value = 999; fps.dispatchEvent(new Event('change'));
        equal(mode().fps, 24, 'fps fora de 1..240 não vale');
        equal(+fps.value, 24, 'e o campo volta ao valor do arquivo');
    },
    'nova layer entra no topo, vazia, e já fica em edição; duplicar põe a cópia acima': async () => {
        const h = await open();
        click($('edLayerNew'));
        equal(names()[0], 'Layer 4', 'no topo da lista');
        equal(h.app.ed.layerName, 'Layer 4', 'em edição');
        equal(mode().layers.at(-1).frames, [{t: 0, keys: {}}], 'vazia');
        click(row('fundo').querySelector('[data-dup]'));
        equal(names(), ['Layer 4', 'topo', 'brilho', 'fundo 2', 'fundo'], 'a cópia fica logo acima da original');
        equal(h.app.ed.layerName, 'fundo 2', 'a cópia fica em edição');
    },
    'excluir layer: a última não pode, e Desfazer devolve': async () => {
        const h = await open();
        click(row('brilho').querySelector('[data-del]'));
        equal(names(), ['topo', 'fundo'], 'excluiu');
        click($('edUndo'));
        equal(names(), ['topo', 'brilho', 'fundo'], 'Desfazer devolveu');
        click(row('topo').querySelector('[data-del]')); click(row('brilho').querySelector('[data-del]'));
        assert(row('fundo').querySelector('[data-del]').disabled, 'a única que sobra não se exclui');
    },
    'renomear: a seleção da layer acompanha o nome; nome repetido ou vazio é recusado': async () => {
        const h = await open();
        click(key('Q', 'liveKb'));
        const r = row('fundo');
        r.querySelector('[data-name]').dispatchEvent(new MouseEvent('dblclick', {bubbles: true}));
        const input = r.querySelector('input[data-edit]');
        input.value = 'Chão'; input.dispatchEvent(new KeyboardEvent('keydown', {key: 'Enter', bubbles: true}));
        equal(names(), ['topo', 'brilho', 'Chão'], 'renomeou');
        equal(h.app.ed.layerName, 'Chão', 'segue em edição');
        equal(sel(h), ['Q'], 'a seleção não se perdeu');
        const r2 = row('Chão');
        r2.querySelector('[data-name]').dispatchEvent(new MouseEvent('dblclick', {bubbles: true}));
        const i2 = r2.querySelector('input[data-edit]');
        i2.value = 'topo'; i2.dispatchEvent(new KeyboardEvent('keydown', {key: 'Enter', bubbles: true}));
        assert(toast().includes('já existe'), toast());
        equal(names(), ['topo', 'brilho', 'Chão'], 'nome repetido não vale');
    },
    'reordenar arrastando: a ordem do arquivo muda, a seleção de cada layer continua com ela': async () => {
        const h = await open();
        click(key('Q', 'liveKb'));                          // seleção do fundo
        const grip = row('fundo').querySelector('[data-grip]');
        grip.dispatchEvent(new PointerEvent('pointerdown', {bubbles: true, button: 0, clientY: cx(grip).y}));
        document.dispatchEvent(new PointerEvent('pointermove', {clientY: cx(row('topo')).y}));     // arrasta o fundo para o topo da pilha
        assert(row('topo').classList.contains('outline-2'), 'mostra o destino');
        document.dispatchEvent(new PointerEvent('pointerup', {clientY: cx(row('topo')).y}));
        equal(mode().layers.map((l) => l.name), ['brilho', 'topo', 'fundo'], 'fundo agora é a última (a de cima)');
        equal(names(), ['fundo', 'topo', 'brilho'], 'lista acompanha');
        equal(h.app.ed.layerName, 'fundo', 'a layer movida segue em edição');
        equal(sel(h), ['Q'], 'e com a seleção dela');
        click($('edUndo'));
        equal(mode().layers.map((l) => l.name), ['fundo', 'brilho', 'topo'], 'Desfazer devolve a ordem');
    },
    'reordenar pelo teclado: Alt+↑ sobe a layer na pilha': async () => {
        const h = await open();
        row('fundo').dispatchEvent(new KeyboardEvent('keydown', {key: 'ArrowUp', altKey: true, bubbles: true}));
        equal(names(), ['topo', 'fundo', 'brilho'], 'subiu uma');
        row('topo').dispatchEvent(new KeyboardEvent('keydown', {key: 'ArrowUp', altKey: true, bubbles: true}));
        equal(names(), ['topo', 'fundo', 'brilho'], 'a de cima não sobe mais');
    },
    'texto editado à mão que tira a layer escolhida cai na primeira de quadros sem quebrar': async () => {
        const h = await open();
        pick('topo');
        const t = animation('so-fundo', {layers: [{type: 'frames', name: 'fundo', frames: [{t: 0, keys: {}}]}]});
        $('liveText').value = t; applyLiveText(t);
        equal(h.app.ed.layerName, 'fundo', 'a escolha sumiu: usa a que existe');
        equal(names(), ['fundo'], 'lista refeita');
    },
};
