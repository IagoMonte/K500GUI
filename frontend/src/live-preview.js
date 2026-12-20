// Aba Live mode: simulador de arquivos .k5live (formato e motor em livemode.js; spec em livemode.md).
// Não mexe no estado dos perfis (nada fica "pendente"): só lê o texto, compila e anima o teclado virtual.
import {$, KEY, toast, roveKeys} from './ui.js';
import {isCompact} from './compact.js';
import {app} from './store.js';
import {parseLiveMode, uniqueErrors, cssColor, loopTime} from './livemode.js';
import {buildKeys} from './effects.js';
import {toggleKey} from './model.js';
import {persist} from './session.js';
import {paintSvc, pollSvc} from './live-service.js';
import {refreshGallery, confirmReplace, replaceText} from './live-gallery.js';
import {renderEditor, renderSel} from './live-editor.js';
import {soloMode} from './framedit.js';
import {fitLiveView} from './live-layout.js';
import {updatePlayhead} from './live-timeline.js';

export function setView(v) {
    app.view = v; document.documentElement.dataset.view = v;
    $('profileView').style.display = v === 'profile' ? '' : 'none';
    $('ledBar').style.display = v === 'profile' ? '' : 'none';
    $('liveView').style.display = v === 'live' ? 'flex' : 'none';
    pollSvc(v === 'live');
    if (v === 'live') { fitLiveView(); refreshGallery(); }
}

export function applyLiveText(text) {
    const {live} = app;
    live.pending = false;
    try {
        const m = parseLiveMode(text);
        const code = m.layers.map((l) => l.code ?? '').join('\u0000');
        if (code !== live.code) { app.renderers.previewer.reset(); live.code = code; }
        app.svc.err = ''; paintSvc();
        live.mode = m; live.compiled = {duration: m.duration}; live.rev++; live.errors = []; live.parseError = ''; live.errSig = null;   // null força redesenhar a caixa de erros
        $('liveName').textContent = '· ' + (m.name || 'sem nome');
    } catch (e) { live.parseError = e.message; live.errSig = null; }   // mantém o último modo válido rodando
    paintLive();
    if (app.view === 'live') renderEditor();
    persist();
}

function renderLiveKb() {
    const {live, ed} = app;
    const kb = $('liveKb');
    kb.innerHTML = '';
    app.layouts[app.state.size].forEach((blk) => {
        const b = document.createElement('div');
        b.className = 'flex flex-col gap-1';
        blk.forEach((r) => {
            const row = document.createElement('div');
            if (r.gap) { row.className = 'h-2.5'; b.appendChild(row); return; }
            row.className = 'flex h-[38px] gap-1';
            r.keys.forEach((k) => {
                const d = document.createElement('div');
                d.className = KEY + (k.blank ? ' invisible' : '') + ' cursor-default';
                d.style.setProperty('--w', k.w);
                if (!k.blank) {
                    d.textContent = k.label; d.dataset.k = k.id; live.labels[k.id] = k.label;
                    const dot = document.createElement('i');   // marca: a tecla tem cor própria no quadro atual
                    dot.dataset.dot = '1'; dot.style.display = 'none';
                    dot.className = 'absolute right-1 top-1 size-[5px] rounded-full bg-accent';
                    d.appendChild(dot);
                    d.setAttribute('role', 'button'); d.setAttribute('aria-label', k.label);
                    d.onkeydown = (e) => {
                        if (e.key !== 'Enter' && e.key !== ' ') return;
                        e.preventDefault();
                        ed.sel = (e.ctrlKey || e.metaKey || e.shiftKey) ? toggleKey(ed.sel, k.id) : [k.id];
                        renderSel();
                    };
                    d.onmousedown = (e) => {
                        e.preventDefault();
                        document.activeElement?.blur();
                        if (e.ctrlKey || e.metaKey || e.shiftKey) ed.sel = toggleKey(ed.sel, k.id);
                        else ed.sel = ed.sel.length === 1 && ed.sel[0] === k.id ? [] : [k.id];
                        ed.drag = true; renderSel();
                    };
                    d.onmouseenter = () => { if (ed.drag && !ed.sel.includes(k.id)) { ed.sel.push(k.id); renderSel(); } };
                }
                row.appendChild(d);
            });
            b.appendChild(row);
        });
        kb.appendChild(b);
    });
    live.keys = buildKeys(app.layouts[app.state.size]);
    live.els = new Map([...kb.querySelectorAll('[data-k]')].map((e) => [e.dataset.k, e]));
    live.size = app.state.size;
    ed.sel = ed.sel.filter((id) => live.els.has(id));
    roveKeys(kb, '[data-k]');
    fitLiveKb();
}
export function fitLiveKb() {
    const w = $('liveKbWrap'), kb = $('liveKb');
    kb.style.transform = 'none';
    if (!kb.offsetWidth) return;
    let sc = Math.min(2, w.clientWidth / kb.offsetWidth);
    const pv = $('livePreview');   // janela baixa: o preview também cabe na altura (menos título e barra de play)
    if (isCompact() && pv.clientHeight) sc = Math.min(sc, Math.max(0.5, (pv.clientHeight - 150) / kb.offsetHeight));
    kb.style.transform = `scale(${sc})`;
    w.style.height = (kb.offsetHeight * sc) + 'px';
}

function liveErrorBox(runtimeErrors) {
    const {live} = app;
    const lines = [];
    if (live.parseError) lines.push(...live.parseError.split('\n'));
    const u = uniqueErrors(runtimeErrors, 6);
    u.list.forEach((e) => lines.push(`${e.layer}${e.key ? ' · tecla ' + e.key : ''}: ${e.message}${e.count > 1 ? ` (×${e.count})` : ''}`));
    if (u.hidden) lines.push(`… e mais ${u.hidden} erro(s)`);
    const sig = lines.join('\n');
    if (sig === live.errSig) return;
    live.errSig = sig;
    const box = $('liveErrors');
    box.textContent = '';
    lines.forEach((l) => { const d = document.createElement('div'); d.textContent = l; box.appendChild(d); });
    box.style.display = lines.length ? 'flex' : 'none';
    $('liveStatus').textContent = live.parseError ? 'arquivo inválido: mostrando o último válido' : (lines.length ? 'fórmula com erro' : '');
    $('liveStatus').className = 'text-[12px] ' + (lines.length ? 'text-danger' : 'text-muted');
}

function paintKeys(colors) {
    app.live.keys.forEach((k, i) => {
        const el = app.live.els.get(k.id);
        if (!el) return;
        const c = colors ? cssColor(colors[i]) : 'transparent';
        el.style.setProperty('--glow', c);
        el.style.borderColor = c === 'transparent' ? '#000' : c;
    });
}
// Um pedido por vez ao worker; o que mudar enquanto ele trabalha é desenhado em seguida.
async function drawLive() {
    const {live} = app;
    if (live.drawing) { live.again = true; return; }
    live.drawing = true;
    do {
        live.again = false;
        const rev = live.rev;
        if (live.hung === rev) break;
        try {
            const r = await app.renderers.previewer.call({op: 'frame', mode: soloMode(live.mode, live.solo), rev, keys: live.keys, t: live.t}, 1500);
            if (rev !== live.rev) { live.again = true; continue; }
            paintKeys(r.colors); live.errors = r.errors;
        } catch (e) {
            if (rev !== live.rev) { live.again = true; continue; }
            live.hung = rev; paintKeys(null); live.errors = [{layer: 'fórmula', key: null, message: e.message}];
        }
        liveErrorBox(live.errors);
    } while (live.again);
    live.drawing = false;
}
export function paintLive() {
    const {live} = app;
    liveErrorBox(live.errors);
    if (!live.compiled || !live.els.size) return;
    const d = live.compiled.duration, lt = loopTime(live.t, d);
    if (document.activeElement !== $('liveTime')) $('liveTime').value = Math.round(lt / d * 1000);
    $('liveClock').textContent = `${lt.toFixed(2)} / ${d.toFixed(2)} s`;
    updatePlayhead();
    drawLive();
}

function liveTick(now) {
    const {live} = app;
    live.raf = 0;
    if (app.view !== 'live' || !live.playing) return;
    const dt = live.last ? Math.min(0.1, (now - live.last) / 1000) : 0;   // limita o salto se a janela ficou parada
    live.last = now;
    live.t += dt * live.speed;
    paintLive();
    live.raf = requestAnimationFrame(liveTick);
}
export function syncLive() {
    const {live} = app;
    if (app.view === 'live' && live.playing) { if (!live.raf) { live.last = 0; live.raf = requestAnimationFrame(liveTick); } }
    else if (live.raf) { cancelAnimationFrame(live.raf); live.raf = 0; }
    $('livePlay').textContent = live.playing ? 'Pausar' : 'Reproduzir';
}
export function renderLive() {
    const {live} = app;
    if (app.view !== 'live') { syncLive(); return; }
    if (live.size !== app.state.size || !live.els.size) renderLiveKb(); else fitLiveKb();
    paintLive(); syncLive(); renderEditor();
}

// Quem age sobre o modo (enviar, editar, salvar) aplica antes o que ainda está só no campo.
export function flushText() {
    clearTimeout(app.live.debounce);
    if (app.live.pending) applyLiveText($('liveText').value);
}

export function bindLivePreview() {
    const {live} = app;
    live.playing = !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    $('livePlay').onclick = () => { live.playing = !live.playing; syncLive(); paintLive(); };
    $('liveSpeed').onchange = (e) => { live.speed = +e.target.value; };
    $('liveTime').oninput = (e) => {
        if (!live.compiled) return;
        const d = live.compiled.duration;
        live.t = Math.floor(live.t / d) * d + (+e.target.value / 1000) * d;
        paintLive();
    };
    $('liveText').oninput = () => { persist(); clearTimeout(live.debounce); live.debounce = setTimeout(flushText, 250); live.pending = true; };
    $('liveFile').onchange = async (e) => {
        const f = e.target.files[0];
        e.target.value = '';
        if (!f) return;
        const text = await f.text();
        if (!(await confirmReplace())) return;
        replaceText(text);
        app.store.opened = null;
        persist();
        toast(live.parseError ? `${f.name}: arquivo inválido (veja os erros)` : `Arquivo carregado: ${f.name}`);
    };
    $('liveCopy').onclick = async () => {
        const ta = $('liveText');
        try { await navigator.clipboard.writeText(ta.value); } catch { ta.select(); document.execCommand('copy'); }
        toast('Copiado');
    };
}

export function bindLiveResize() {
    window.addEventListener('resize', () => { if (app.view === 'live') fitLiveKb(); });
}
