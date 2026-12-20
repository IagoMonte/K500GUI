// Entrada da UI. Só o que depende do Vite (CSS, worker, arquivo cru) fica aqui: os demais módulos rodam no
// Node e são testados lá (frontend/test).
import './style.css';
import LiveWorker from './liveworker.js?worker&inline';
import sampleLive from '../test/fixtures/onda-arco-iris.k5live?raw';
import {createRenderer} from './liveclient.js';
import {app} from './store.js';
import {bindAll, load} from './boot.js';

const worker = () => new LiveWorker();
app.renderers = {previewer: createRenderer(worker), exporter: createRenderer(worker), thumbnailer: createRenderer(worker)};
app.sample = sampleLive;
bindAll();
await load();
