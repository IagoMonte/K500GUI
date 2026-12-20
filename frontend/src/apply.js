// Salvar, Aplicar, Redefinir e a regra de acesso ao teclado.
import {Apply, UdevRuleInstalled, RemoveUdevRule} from '../wailsjs/go/main/App';
import {$, toast} from './ui.js';
import {app, P, blocked, once} from './store.js';
import {clone, skippedRemaps} from './model.js';
import {saveProfile} from './profiles.js';
import {render} from './render.js';

// Aplicar só manda ao teclado (dá para testar sem mexer no que está salvo). profile = o que mandar.
export async function applyProfile(prefix, profile = P()) {
    if (blocked()) return;   // a tela é de exemplo: não pode ir para a flash por cima da configuração do usuário
    const snapshot = clone(app.state), i = app.cur;
    snapshot.profiles[i] = clone(profile);
    const out = skippedRemaps({...snapshot.profiles[i].keyMap, ...snapshot.profiles[i].binds}, app.keyData[snapshot.size] || {});
    const note = out.length ? ` Fora deste layout (não enviados): ${out.join(', ')}.` : '';
    $('apply').disabled = $('applySave').disabled = true;
    try {
        if (app.svc.preparing) app.renderers.exporter.reset();   // ainda calculando: cancela (esperar uma fórmula travada prenderia o Aplicar)
        await app.svc.inflight.catch(() => {});
        const dir = await Apply(snapshot, i);
        toast(`${prefix}Aplicado ao teclado.${note} Cópia dos arquivos em ${dir}`, 6000);
    } catch (err) {
        toast(prefix + 'Não aplicado: ' + err, 6000);
    } finally {
        $('apply').disabled = $('applySave').disabled = false;
        refreshRuleButton();   // o modal de permissão pode ter instalado a regra
    }
}

// "Remover regra de acesso": só aparece se a regra udev do app existe. O modal (Go) avisa que o
// acesso já concedido só cai ao reconectar o teclado ou reiniciar o PC.
export async function refreshRuleButton() {
    let installed = false;
    try { installed = await UdevRuleInstalled(); } catch { /* sem binding (testes) */ }
    $('removeRule').classList.toggle('hidden', !installed);
}

export function bindApply() {
    $('save').onclick = once(saveProfile);
    $('apply').onclick = once(() => applyProfile(''));
    $('applySave').onclick = once(async () => { const p = await saveProfile(); if (p) await applyProfile('Salvo. ', p); });
    $('removeRule').onclick = async () => {
        try {
            await RemoveUdevRule();
            await refreshRuleButton();
            if ($('removeRule').classList.contains('hidden')) toast('Regra removida. O acesso só cai ao desconectar e reconectar o teclado ou reiniciar o PC', 7000);
        } catch (err) {
            toast('Regra não removida: ' + err, 6000);
        }
    };
    $('reset').onclick = () => { app.state.profiles[app.cur] = clone(app.saved.profiles[app.cur]); app.sel = []; render(); toast('Alterações descartadas'); };
}
