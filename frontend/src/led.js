// Rodapé do LED: modo, cor, brilho e velocidade.
import {$} from './ui.js';
import {app, P, name} from './store.js';
import {COLORS, usesColor} from './model.js';
import {styleKeys} from './keyboard.js';
import {persist} from './session.js';
import {render} from './render.js';

export function setColor(c, live) {
    const l = P().led;
    if (app.sel.length) app.sel.forEach((k) => (l.keys[k] = c)); else l.color = c;
    if (live) { styleKeys(); persist(); } else render();
}

export function renderLed() {
    const l = P().led, {sel} = app;
    $('ledMode').value = l.mode;
    $('bri').value = l.bri; $('briV').textContent = l.bri + '/4';
    $('spd').value = l.spd; $('spdV').textContent = l.spd + '/4';
    const target = sel.length ? (l.keys[sel[0]] || null) : l.color;
    $('colorLbl').innerHTML = sel.length ? `<b class="font-bold text-accent">${sel.length === 1 ? name(sel[0]) : sel.length + ' teclas'}</b>` : 'teclado todo';
    const s = $('swatches');
    s.innerHTML = '';
    COLORS.forEach((c) => {
        const d = document.createElement('button');
        d.type = 'button'; d.setAttribute('aria-label', 'Cor ' + c); d.setAttribute('aria-pressed', target === c ? 'true' : 'false');
        d.className = 'sw size-6 cursor-pointer rounded-full border-2 ' + (target === c ? 'border-ink' : 'border-transparent');
        d.style.background = c;
        d.onclick = () => setColor(c);
        s.appendChild(d);
    });
    const ci = document.createElement('input');
    ci.type = 'color'; ci.setAttribute('aria-label', 'Cor personalizada'); ci.value = target || l.color;
    ci.className = 'h-8 w-[42px] rounded-md border border-line bg-input p-0.5';
    ci.oninput = (e) => setColor(e.target.value, true);
    ci.onchange = () => render();
    s.appendChild(ci);
    const ownN = Object.keys(l.keys).length;
    $('resetOwn').style.display = ownN && !sel.length ? '' : 'none';
    $('resetOwn').textContent = `Limpar cores por tecla (${ownN})`;
    const off = !usesColor(l);
    s.style.opacity = off ? .4 : 1; s.style.pointerEvents = off ? 'none' : '';
    s.querySelectorAll('button, input').forEach((x) => { x.disabled = off; });
    s.title = off ? 'Os efeitos do teclado usam as próprias cores (arco-íris). Só o modo Estático usa esta cor.' : '';
}

export function bindLed() {
    $('ledMode').onchange = (e) => { P().led.mode = e.target.value; render(); };
    $('resetOwn').onclick = () => { P().led.keys = {}; render(); };
    $('bri').oninput = (e) => { P().led.bri = +e.target.value; render(); };
    $('spd').oninput = (e) => { P().led.spd = +e.target.value; render(); };
}
