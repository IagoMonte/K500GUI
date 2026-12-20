import {$, TAB, revealInStrip} from './ui.js';
import {app, once} from './store.js';
import {openProfile, newProfile, renameProfile, deleteProfile} from './profiles.js';
import {setView} from './live-preview.js';
import {render} from './render.js';

export function renderTabs() {
    const {state, view, cur} = app;
    const t = $('tabs');
    t.innerHTML = '';
    const list = document.createElement('div');
    list.className = 'no-scrollbar -mb-px flex min-w-0 items-end gap-0.5 overflow-x-auto overflow-y-hidden pb-px';
    list.setAttribute('aria-label', 'Perfis');
    list.onwheel = (e) => { list.scrollLeft += e.deltaY + e.deltaX; e.preventDefault(); };
    const ACTIVE = 'border-line bg-panel font-semibold text-ink shadow-[0_1px_0_var(--panel)]', IDLE = 'border-transparent bg-transparent text-muted';
    state.profiles.forEach((p, i) => {
        const b = document.createElement('button');
        b.className = `tab ${TAB} ` + (view === 'profile' && i === cur ? ACTIVE : IDLE);
        if (p.name.length > 24) b.title = p.name;   // só quando é cortado: senão o balão atrapalha
        b.appendChild(Object.assign(document.createElement('span'), {textContent: p.name, className: 'inline-block max-w-[200px] truncate align-bottom'}));
        if (view === 'profile' && i === cur) b.setAttribute('aria-current', 'page');
        b.onclick = () => once(openProfile)(i);
        b.ondblclick = () => once(renameProfile)(i);
        // Teclado: F2 renomeia, Delete apaga (o × só atende o mouse).
        b.title = (b.title ? b.title + ' · ' : '') + 'F2 renomeia' + (state.profiles.length > 1 ? ', Delete apaga' : '');
        b.onkeydown = (e) => {
            if (e.key === 'F2') { e.preventDefault(); once(renameProfile)(i); }
            else if (e.key === 'Delete' && view === 'profile' && i === cur && state.profiles.length > 1) { e.preventDefault(); once(deleteProfile)(); }
        };
        if (view === 'profile' && i === cur && state.profiles.length > 1) {
            const x = document.createElement('span');
            x.dataset.del = '1'; x.setAttribute('aria-hidden', 'true'); x.textContent = '×'; x.title = 'Apagar perfil';
            x.className = 'ml-2 font-normal text-muted hover:text-danger';
            x.onclick = (e) => { e.stopPropagation(); once(deleteProfile)(); };
            x.ondblclick = (e) => e.stopPropagation();
            b.appendChild(x);
        }
        list.appendChild(b);
    });
    t.appendChild(list);
    const a = document.createElement('button');
    a.className = `tab ${TAB} border-transparent bg-transparent text-accent`;
    a.textContent = '+ Perfil';
    a.onclick = once(newProfile);
    t.appendChild(a);
    // Aba fixa à direita: o simulador de live mode (não pertence a nenhum perfil).
    const l = document.createElement('button');
    l.className = `tab ${TAB} ml-auto ` + (view === 'live' ? ACTIVE : IDLE);
    l.id = 'liveTab'; if (view === 'live') l.setAttribute('aria-current', 'page');
    l.textContent = 'Live mode';
    l.onclick = () => { app.sel = []; setView('live'); render(); };
    t.appendChild(l);
    if (view === 'profile') revealInStrip(list, list.children[cur]);
}
