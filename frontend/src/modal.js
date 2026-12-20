// Modal: permissão do USB (o Go emite "permission:ask") e perguntas da própria UI.
import {AnswerPermission} from '../wailsjs/go/main/App';
import {EventsOn} from '../wailsjs/runtime/runtime';
import {$} from './ui.js';

let open = false, queue = Promise.resolve();
export const modalIsOpen = () => open;

export function showModal(p, done) {
    queue = queue.then(() => new Promise((resolve) => openModal(p, (choice) => { resolve(); done(choice); })));
}
function openModal(p, done) {
    const app = document.body.firstElementChild;
    open = true; app.inert = true;
    const mm = $('macroModal'), opener = document.activeElement;
    if (mm) mm.inert = true;   // o editor de macro fica por trás da pergunta: sem Tab para ele
    const m = $('permModal'), btns = $('permBtns');
    const cancel = p.buttons[p.buttons.length - 1];
    let answered = false;
    const answer = (choice) => {
        if (answered) return;
        answered = true;
        m.classList.replace('flex', 'hidden');
        document.removeEventListener('keydown', onKey);
        open = false; app.inert = false;
        if (mm) mm.inert = false;
        if (opener?.isConnected && opener !== document.body) opener.focus();
        done(choice);
    };
    const onKey = (e) => { if (e.key === 'Escape') answer(cancel); };
    $('permTitle').textContent = p.title;
    $('permMsg').textContent = p.message;
    $('permRule').textContent = p.rule;
    $('permRule').hidden = !p.rule;
    btns.textContent = '';
    p.buttons.forEach((label, i) => {
        const b = document.createElement('button');
        b.textContent = label;
        b.className = i === 0
            ? 'cursor-pointer rounded-[7px] border border-accent bg-accent px-[14px] py-[8px] font-semibold text-on-accent'
            : 'cursor-pointer rounded-[7px] border border-line bg-input px-[14px] py-[8px] text-ink';
        b.onclick = () => answer(label);
        btns.append(b);
    });
    m.onclick = (e) => { if (e.target === m) answer(cancel); };
    document.addEventListener('keydown', onKey);
    m.classList.replace('hidden', 'flex');
    btns.lastElementChild.focus(); // foco em Cancelar: Enter nunca altera o sistema
}
export function bindModal() {
    if (window.runtime) EventsOn('permission:ask', (p) => showModal(p, AnswerPermission));
}
export const ask = (title, message, buttons) => new Promise((resolve) => showModal({title, message, rule: '', buttons}, resolve));
