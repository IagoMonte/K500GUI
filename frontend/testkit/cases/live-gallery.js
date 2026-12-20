import {start, assert, equal, animation, $, click, answer, modalTitle, toast, until, sleep} from '../harness.js';
import {setView} from '../../src/live-preview.js';
import {saveAnimation, openAnimation, refreshGallery, newAnimation} from '../../src/live-gallery.js';
import {edUndo} from '../../src/live-editor.js';

const cards = () => [...document.querySelectorAll('#liveGallery [data-file]')].map((b) => b.dataset.file);
const write = (t) => { $('liveText').value = t; };

export default {
    'salvar de novo grava no mesmo arquivo; mudar o nome cria outro': async () => {
        const h = await start();
        setView('live');
        write(animation('a'));
        assert(await saveAnimation(), 'salvou');
        assert(await saveAnimation(), 'de novo');
        write(animation('b'));
        await saveAnimation();
        equal(h.calls.LiveSave.map((c) => [c[1], c[2]]), [['', false], ['a.k5live', true], ['', false]], 'arquivo e substituir');
    },
    'substituir a animação de outra pede confirmação': async () => {
        const h = await start({api: {LiveSave: (t, file, over) => (over ? 'a.k5live' : Promise.reject('já existe uma animação "a"'))}});
        write(animation('a'));
        let done = saveAnimation();
        await answer('Cancelar');
        equal(await done, false, 'não substituiu');
        done = saveAnimation();
        await answer('Substituir');
        equal(await done, true, 'substituiu');
        equal(h.calls.LiveSave.at(-1).slice(1), ['', true], 'com autorização');
    },
    'arquivo inválido não é salvo': async () => {
        const h = await start();
        write('{');
        equal(await saveAnimation(), false, 'recusa');
        equal(h.calls.LiveSave, undefined, 'não chamou');
        assert(toast().includes('Corrija'), toast());
    },
    'o cartão abre a animação e Desfazer devolve o texto anterior': async () => {
        const h = await start();
        h.gallery.push({file: 'g.k5live', text: animation('g')});
        setView('live');
        await until(() => cards().includes('g.k5live'), 'listar');
        click(document.querySelector('[data-file="g.k5live"]'));
        await until(() => h.app.live.mode.name === 'g', 'abrir');
        equal(h.app.store.opened, {file: 'g.k5live', name: 'g'}, 'aberta');
        equal(modalTitle(), null, 'o exemplo não conta como não salvo');
        edUndo(false);
        equal([h.app.live.mode.name, h.app.store.opened], ['Exemplo', null], 'voltou, e salvar não sobrescreve a galeria');
    },
    'animação que sumiu do disco avisa': async () => {
        await start();
        await openAnimation('sumiu.k5live');
        assert(toast().includes('não está mais'), toast());
    },
    'prévia que trava não segura os outros cartões': async () => {
        const h = await start();
        h.gallery.push({file: 'ruim.k5live', text: '{'}, {file: 'boa.k5live', text: animation('boa')});
        await refreshGallery();
        equal(cards(), ['ruim.k5live', 'boa.k5live'], 'todos aparecem');
        assert(document.querySelector('[data-file="ruim.k5live"]').title.includes('sem prévia'), 'o quebrado explica');
        await sleep(10);
        equal(h.app.renderers.thumbnailer.calls.length, 1, 'só o válido foi desenhado');
    },
    'Nova cria uma animação limpa, pronta para pintar, sem gravar na galeria': async () => {
        const h = await start();
        setView('live');
        await newAnimation();
        const m = JSON.parse($('liveText').value);
        equal([m.name, m.layers.length, m.layers[0].type, m.layers[0].frames], ['Nova animação 1', 1, 'frames', [{t: 0, keys: {}}]], 'arquivo em branco');
        equal(h.calls.LiveSave, undefined, 'só grava quando o usuário manda Salvar');
        equal($('liveStatus').textContent.includes('inválido'), false, 'o motor aceita');
        assert(await saveAnimation(), 'Salvar guarda com o nome novo');
        equal(h.calls.LiveSave[0][1], '', 'arquivo novo, não substitui outro');
    },
    'Nova não repete o nome de uma animação salva': async () => {
        const h = await start();
        setView('live');
        h.gallery.push({file: 'Nova animação 1.k5live', text: animation('Nova animação 1')});
        await newAnimation();
        equal(JSON.parse($('liveText').value).name, 'Nova animação 2', 'pula o nome existente');
    },
    'Nova com animação não salva pergunta antes de trocar': async () => {
        await start();
        setView('live');
        write(animation('rascunho'));
        let done = newAnimation();
        await answer('Cancelar');
        await done;
        equal(JSON.parse($('liveText').value).name, 'rascunho', 'Cancelar mantém o que estava');
        done = newAnimation();
        await answer('Descartar');
        await done;
        equal(JSON.parse($('liveText').value).name, 'Nova animação 1', 'Descartar troca');
    },
    'Nova pode ser desfeita (Ctrl+Z traz o texto de antes)': async () => {
        await start();
        setView('live');
        write(animation('antes'));
        await saveAnimation();
        await newAnimation();
        edUndo();
        equal(JSON.parse($('liveText').value).name, 'antes', 'desfazer');
    },
};
