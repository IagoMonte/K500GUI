import {start, assert, equal, $, key, click, answer, modalTitle, toast, until, sleep} from '../harness.js';

const tab = (name) => [...document.querySelectorAll('#tabs .tab')].find((t) => t.textContent.replace('×', '') === name);
const names = (h) => h.app.state.profiles.map((p) => p.name);
const paint = (i) => click(document.querySelectorAll('#swatches .sw')[i]);

export default {
    'sair de um perfil não salvo pergunta, e Cancelar não sai': async () => {
        const h = await start();
        paint(5);
        click(tab('Jogos'));
        await answer('Cancelar');
        equal(h.app.cur, 0, 'ficou');
        equal(h.calls.SaveProfile, undefined, 'nada salvo');
        equal(h.app.state.profiles[0].led.color, '#0a84ff', 'a edição continua na tela');
    },
    'Descartar volta ao salvo e troca de perfil': async () => {
        const h = await start();
        const before = h.app.saved.profiles[0].led.color;
        paint(5);
        click(tab('Jogos'));
        await answer('Descartar');
        await until(() => h.app.cur === 1, 'abrir o Jogos');
        equal(h.app.state.profiles[0].led.color, before, 'descartou');
        equal(h.calls.SaveProfile, undefined, 'sem gravar');
    },
    'Salvar que falha não deixa sair (não perde a edição)': async () => {
        const h = await start({api: {SaveProfile: () => Promise.reject('disco cheio')}});
        paint(5);
        click(tab('Jogos'));
        await answer('Salvar');
        await sleep(30);
        equal(h.app.cur, 0, 'ficou');
        assert(toast().includes('disco cheio'), toast());
        equal(h.app.state.profiles[0].led.color, '#0a84ff', 'edição preservada');
    },
    'salvo é o que foi mandado, mesmo que a tela mude no meio': async () => {
        let release;
        const h = await start({api: {SaveProfile: () => new Promise((r) => (release = () => r('')))}});
        paint(5);
        $('save').click();
        await until(() => release, 'o Go receber');
        paint(3);
        release();
        await sleep(30);
        equal(h.app.saved.profiles[0].led.color, '#0a84ff', 'o que está em disco');
        assert($('dirty').textContent !== '', 'a edição feita durante o voo segue pendente');
    },
    'perfil novo nasce salvo e não repete nome de pasta existente': async () => {
        const h = await start({api: {SaveProfile: (size, p) => (p.name === 'Perfil 4' ? Promise.reject('já existe') : '')}});
        click(tab('+ Perfil'));
        await until(() => h.app.state.profiles.length === 4, 'criar');
        equal(names(h).at(-1), 'Perfil 5', 'pulou o nome ocupado no disco');
        equal(h.app.cur, 3, 'abriu o novo');
        equal($('dirty').textContent, '', 'já nasce salvo');
    },
    'renomear recusa nome repetido sem tocar no disco': async () => {
        const h = await start();
        window.prompt = () => 'Jogos';
        tab('Perfil 1').dispatchEvent(new MouseEvent('dblclick'));
        await sleep(30);
        equal(h.calls.RenameProfile, undefined, 'não chamou o Go');
        window.prompt = () => '  Novo  ';
        tab('Perfil 1').dispatchEvent(new MouseEvent('dblclick'));
        await until(() => names(h)[0] === 'Novo', 'renomear');
        equal(h.calls.RenameProfile, [['Perfil 1', 'Novo']], 'nome sem espaços');
        equal(h.app.saved.profiles[0].name, 'Novo', 'o salvo acompanha a pasta');
    },
    'apagar pede confirmação e sempre sobra um perfil': async () => {
        const h = await start();
        click(tab('Perfil 1').querySelector('[data-del]'));
        await answer('Cancelar');
        equal(h.calls.DeleteProfile, undefined, 'cancelado');
        for (const name of ['Perfil 1', 'Jogos']) {
            click(tab(name).querySelector('[data-del]'));
            await answer('Apagar');
            await until(() => !tab(name), 'sumir ' + name);
        }
        equal(names(h), ['Trabalho'], 'sobrou um');
        assert(!document.querySelector('#tabs [data-del]'), 'o último não tem ×');
        equal(modalTitle(), null, 'sem pergunta pendente');
    },
    'clique repetido enquanto o Go trabalha não faz duas vezes': async () => {
        const h = await start({api: {Apply: () => new Promise((r) => setTimeout(() => r('/d'), 60))}});
        $('apply').click();
        $('apply').disabled = false;
        $('apply').click();
        await sleep(120);
        equal(h.calls.Apply.length, 1, 'uma gravação');
        assert(key('Q'), 'tela inteira');
    },
};
