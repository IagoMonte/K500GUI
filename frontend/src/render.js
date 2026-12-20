// Redesenha a tela inteira a partir do estado.
import {$, keepFocus} from './ui.js';
import {app, dirtyAt} from './store.js';
import {persist} from './session.js';
import {renderTabs} from './tabs.js';
import {renderMacros} from './macros.js';
import {renderKb, fitKb} from './keyboard.js';
import {renderKeyInfo} from './keyinfo.js';
import {renderLed} from './led.js';
import {renderActionsPanel} from './actions-panel.js';
import {syncAnim} from './anim.js';
import {renderLive} from './live-preview.js';

export function render() {
    keepFocus(() => { renderTabs(); renderMacros(); renderKb(); fitKb(); renderKeyInfo(); renderLed(); renderActionsPanel(); syncAnim(); renderLive(); });
    const d = dirtyAt(app.cur);
    $('dirty').textContent = d ? 'Alterações não salvas' : '';
    $('save').disabled = !d;
    persist();
}
