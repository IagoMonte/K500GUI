// Lógica pura do mockup (sem DOM): testável em node.

// Paleta rápida de LED (visual.md §2).
export const COLORS = ['#ff3b30', '#ff9500', '#ffd60a', '#34c759', '#00c7be', '#0a84ff', '#bf5af2', '#ffffff'];

export const clone = (v) => JSON.parse(JSON.stringify(v));

// A ordem das chaves não é mudança (tirar uma cor e pôr de volta deixa o perfil igual).
const stable = (v) => JSON.stringify(v, (_, x) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : 1))) : x));
export const isDirty = (state, saved) => stable(state) !== stable(saved);

export function hexA(hex, alpha) {
    const n = parseInt(hex.slice(1), 16);
    return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${alpha})`;
}

// Só o estático usa o RGB_COLOR; os efeitos nativos usam as cores rainbow do próprio teclado.
export const usesColor = (led) => led.mode === 'static';

// Cor exibida: off → apagado; senão cor da tecla → efeito/cor global (visual.md §6).
export function keyGlow(led, id, index) {
    if (led.mode === 'off') return 'transparent';
    const alpha = (0.15 + led.bri * 0.2).toFixed(2);
    if (!usesColor(led)) return hexA(COLORS[index % 7], alpha);  // efeito nativo: cores do teclado
    if (led.keys[id]) return hexA(led.keys[id], alpha);
    return hexA(led.color, alpha);
}

// Remove a macro e desfaz/reindexa os vínculos em todos os perfis.
export function deleteMacro(state, index) {
    state.macros.splice(index, 1);
    for (const p of state.profiles) {
        for (const key of Object.keys(p.binds)) {
            if (p.binds[key] === index) delete p.binds[key];
            else if (p.binds[key] > index) p.binds[key]--;
        }
    }
}

// Maior espera depois de um evento (o mesmo limite do Go, profile.MaxMacroWaitMs).
export const MAX_WAIT_MS = 45000;
// Slots de macro do teclado (profile.MaxMacros no Go).
export const MAX_MACROS = 8;

// Grava passos de macro a partir de eventos de tecla com carimbo de tempo. A espera entre dois eventos fica
// no primeiro (assim o teclado a guarda). Não aceita o que o Go recusaria: apertar o que já está apertado
// (repeat do teclado) e soltar o que não foi apertado.
export class MacroRecorder {
    constructor() { this.steps = []; this.down = []; this.last = 0; }

    event(key, up, t) {
        const held = this.down.includes(key);
        if (up !== held) return false;
        const prev = this.steps[this.steps.length - 1];
        if (prev) prev.wait = Math.min(MAX_WAIT_MS, Math.max(0, Math.round(t - this.last)));
        this.steps.push(up ? {key, up: true, wait: 0} : {key, wait: 0});
        this.down = up ? this.down.filter((k) => k !== key) : [...this.down, key];
        this.last = t;
        return true;
    }

    // Solta o que ficou apertado (na ordem inversa) e devolve os passos.
    finish() {
        for (const key of [...this.down].reverse()) this.steps.push({key, up: true, wait: 0});
        this.down = [];
        return this.steps;
    }
}

const fmtMs = (ms) => (ms >= 1000 ? `${String(ms / 1000).replace('.', ',')} s` : `${ms} ms`);
export const stepText = (s, nameOf) => `${nameOf(s.key)} ${s.up ? '↑' : '↓'}${s.wait > 0 ? ' · espera ' + fmtMs(s.wait) : ''}`;
export const macroSeconds = (steps) => steps.reduce((t, s) => t + (s.wait || 0), 0) / 1000;

// Vincula a macro à tecla. A tecla faz uma coisa só: o remap dela sai.
export function bindMacro(profile, id, index) {
    delete profile.keyMap[id];
    profile.binds[id] = index;
}

export const macroUsage = (profile, index) => Object.values(profile.binds).filter((v) => v === index).length;

export function nextMacroName(macros) {
    let n = macros.length + 1;
    while (macros.some((m) => m.name === 'Nova macro ' + n)) n++;
    return 'Nova macro ' + n;
}

export const toggleKey = (sel, id) => (sel.includes(id) ? sel.filter((k) => k !== id) : [...sel, id]);

// ---- keyMap: remap e marca "modificada" (as ações e os dados por tecla vêm do Go) ----

// O que a tecla FAZ: o override do perfil, senão a ação da base.
export const effectiveAction = (profile, id, info) => profile.keyMap[id] ?? info.base;

// Modificada = a ação efetiva difere da natural (o que o rótulo promete). Sem célula nunca é.
export const isModified = (profile, id, info) => info.editable && effectiveAction(profile, id, info) !== info.natural;

// Atribui uma ação. O KeyMap guarda só diferenças da base: voltar ao valor da base apaga o override.
export function setKeyAction(profile, id, actionId, info) {
    if (!info || !info.editable) return false;
    delete profile.binds?.[id];
    if (actionId === info.base) delete profile.keyMap[id]; else profile.keyMap[id] = actionId;
    return true;
}

export const resetKey = (profile, id) => { delete profile.keyMap[id]; delete profile.binds?.[id]; };
export const overrideCount = (profile) => Object.keys(profile.keyMap).length;

const ARROWS = {'key.Up': '↑', 'key.Down': '↓', 'key.Left': '←', 'key.Right': '→'};
const SHORT = {'media.volume-up': 'Vol +', 'media.volume-down': 'Vol −', 'media.play-pause': 'Play', 'media.next': 'Próx', 'media.prev': 'Ant'};
// Rótulo curto para caber na tecla.
export const shortLabel = (a) => ARROWS[a.id] || SHORT[a.id] || a.name;

// Nomes e textos vindos de arquivos nunca entram como HTML.
export const escapeHtml = (s) => String(s).replace(/[&<>"]/g, (c) => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'}[c]));

// O texto do live mode se perde ao ser trocado? Não, se for o exemplo ou igual a algo da galeria.
export const unsavedAnimation = (text, sample, gallery) => !!text.trim() && text !== sample && !gallery.some((i) => i.text === text);

// Remaps que não vão ao teclado porque o layout atual não tem a célula.
export const skippedRemaps = (keyMap, infoByKey) => Object.keys(keyMap).filter((id) => !infoByKey[id]?.editable);

// O teclado só aceita fps inteiro; o formato do arquivo aceita fração.
export const exportFps = (fps) => Math.max(1, Math.round(fps));
