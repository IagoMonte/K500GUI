// Perfis: salvar, abrir, criar, renomear e apagar. Só um perfil pode ter mudanças não salvas: sair dele pergunta.
import {SaveProfile, RenameProfile, DeleteProfile} from '../wailsjs/go/main/App';
import {toast} from './ui.js';
import {app, P, dirtyAt, blocked} from './store.js';
import {clone} from './model.js';
import {ask} from './modal.js';
import {render} from './render.js';
import {setView} from './live-preview.js';

// Devolve o que foi salvo (ou null se não salvou).
export async function saveProfile() {
    if (blocked()) return null;
    const p = clone(P());   // o que foi mandado é o que passa a constar como salvo, mesmo que a tela mude no meio
    try {
        const warn = await SaveProfile(app.state.size, p, app.state.macros, false);
        const i = app.saved.profiles.findIndex((q) => q.name === p.name);
        if (i >= 0) app.saved.profiles[i] = p;
        render();
        toast(warn ? `Salvo ${warn}` : 'Salvo: ' + p.name, warn ? 6000 : 1800);
        return p;
    } catch (e) { toast('Não salvou: ' + e, 6000); return null; }
}

// Devolve true se pode sair do perfil atual. Repete se ele for editado enquanto o salvamento estava em voo.
export async function leaveProfile() {
    while (dirtyAt(app.cur)) {
        const c = await ask(`"${P().name}" tem mudanças não salvas`, 'Só um perfil pode ficar sem salvar. O que fazer?', ['Salvar', 'Descartar', 'Cancelar']);
        if (c === 'Salvar') { if (!(await saveProfile())) return false; continue; }
        if (c !== 'Descartar') return false;
        app.state.profiles[app.cur] = clone(app.saved.profiles[app.cur]);
        render();
    }
    return true;
}

export async function openProfile(i) {
    if (i !== app.cur && !(await leaveProfile())) return;
    app.cur = i; app.sel = []; setView('profile'); render();
}

// O perfil novo já nasce salvo, com a pasta dele.
export async function newProfile() {
    if (blocked() || !(await leaveProfile())) return;
    const {state, saved} = app;
    for (let n = state.profiles.length + 1; n < state.profiles.length + 100; n++) {
        const p = {name: 'Perfil ' + n, led: {mode: 'static', color: '#34c759', bri: 3, spd: 2, keys: {}}, binds: {}, keyMap: {}};
        if (state.profiles.some((q) => q.name === p.name)) continue;
        try { await SaveProfile(state.size, p, state.macros, true); } catch (e) {
            if (String(e).includes('já existe')) continue;
            toast('Não criou o perfil: ' + e, 6000); return;
        }
        state.profiles.push(p); saved.profiles.push(clone(p));
        if (!(await leaveProfile())) { render(); return; }   // o anterior foi editado enquanto o novo era criado
        app.cur = state.profiles.length - 1; app.sel = []; setView('profile'); render();
        return;
    }
}

export async function renameProfile(i) {
    if (blocked()) return;
    const {state, saved} = app;
    const old = state.profiles[i].name, n = (prompt('Nome do perfil', old) || '').trim();
    if (!n || n === old) return;
    if (state.profiles.some((p) => p.name === n)) { toast(`Já existe um perfil "${n}"`, 4000); return; }
    try { await RenameProfile(old, n); } catch (e) { toast('Não renomeou: ' + e, 6000); return; }
    state.profiles[i].name = saved.profiles[i].name = n;
    render();
}

// Apaga o perfil aberto (com o rascunho dele). Sempre sobra um.
export async function deleteProfile() {
    if (blocked()) return;
    const {state, saved} = app;
    const name = saved.profiles[app.cur].name;
    const c = await ask(`Apagar o perfil "${name}"?`, 'A pasta dele é removida do disco e não dá para desfazer. O que já está no teclado não muda.', ['Apagar', 'Cancelar']);
    if (c !== 'Apagar') return;
    try { await DeleteProfile(name); } catch (e) { toast('Não apagou: ' + e, 6000); return; }
    const i = saved.profiles.findIndex((p) => p.name === name);
    state.profiles.splice(i, 1); saved.profiles.splice(i, 1);
    app.cur = Math.min(app.cur, state.profiles.length - 1); app.sel = []; render();
    toast('Apagado: ' + name);
}
