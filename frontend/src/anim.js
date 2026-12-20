// Animação dos efeitos nativos no teclado da aba de perfil (simulador de effects.js).
import {app, P, keyEls} from './store.js';
import {EFFECT_KEYS, buildKeys, effectFrame, makePress, toCss} from './effects.js';
import {usesColor} from './model.js';
import {styleKeys} from './keyboard.js';

export const anim = {raf: 0, keys: [], els: new Map(), presses: [], last: 0, lastPress: -9, size: null};
let reduceMotion = null;
const animActive = () => {
    const l = P().led;
    return app.view === 'profile' && !reduceMotion?.matches && l.mode !== 'off' && !usesColor(l) && EFFECT_KEYS.includes(l.mode);
};

export function addPress(id, t) {
    const k = anim.keys.find((x) => x.id === id);
    if (!k) return;
    anim.presses = anim.presses.filter((p) => t - p.t0 < 3).slice(-24).concat(makePress(k, t));
    anim.lastPress = t;
}

export function paintFrame(t) {
    const l = P().led;
    // reativos sem ninguém tocando: toca uma tecla de vez em quando para o efeito aparecer
    if (l.mode.startsWith('reactive') && anim.keys.length && t - anim.lastPress > 1.6) {
        addPress(anim.keys[Math.floor(Math.abs(Math.sin(t * 12.9898) * 43758.5453) % anim.keys.length)].id, t);
    }
    const frame = effectFrame(l.mode, anim.keys, t, {spd: l.spd, presses: anim.presses});
    anim.keys.forEach((k, i) => {
        const el = anim.els.get(k.id);
        if (!el) return;
        const c = toCss(frame[i], l.bri);
        el.style.setProperty('--glow', c);
        el.style.borderColor = c === 'transparent' ? '#000' : c;
    });
}

function tick(now) {
    anim.raf = 0;
    if (!animActive()) { styleKeys(); return; }
    if (now - anim.last >= 33) { anim.last = now; paintFrame(now / 1000); }
    anim.raf = requestAnimationFrame(tick);
}

export function syncAnim() {
    anim.keys = buildKeys(app.layouts[app.state.size]);
    anim.els = new Map(keyEls().map((e) => [e.dataset.k, e]));
    if (animActive()) { if (!anim.raf) anim.raf = requestAnimationFrame(tick); }
    else if (anim.raf) { cancelAnimationFrame(anim.raf); anim.raf = 0; }
}

const PRESS_KEY = {' ': 'Space', Escape: 'Esc', Control: 'LCtrl', Shift: 'LShift', Alt: 'LAlt', CapsLock: 'Caps', Meta: 'Win'};
export function bindAnim() {
    reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    reduceMotion.addEventListener('change', () => { syncAnim(); styleKeys(); });
    document.addEventListener('keydown', (e) => {
        if (!anim.raf || /^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName)) return;
        addPress(PRESS_KEY[e.key] || (e.key.length === 1 ? e.key.toUpperCase() : e.key), performance.now() / 1000);
    });
}
