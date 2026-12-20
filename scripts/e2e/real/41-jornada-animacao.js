// Jornada, ato 2: montar uma animação do zero no editor de quadros, salvar na galeria, mandar ao teclado, fechar
// o app, reaproveitar e variar um exemplo, esquecer de salvar e aplicar um perfil (o live para).
const until = async (fn, ms = 8000) => { const fim = Date.now() + ms; for (;;) { if (await fn()) return true; if (Date.now() > fim) return false; await wait(80); } };
const aperta = async (id, re) => { await page.evaluate(() => { document.getElementById("toast").textContent = ""; }); await page.click("#" + id); await until(async () => re.test(await toast())); return toast(); };
const enviar = () => aperta("liveSend", /Enviado ao teclado|Não enviou/);
const guardar = () => aperta("liveSave", /Salva:|Não salvou|Corrija/);
const aplicar = () => aperta("apply", /Aplicado ao teclado|Não aplicado/);
const doc = async () => JSON.parse(await liveField());
const camada = async () => (await doc()).layers.find((l) => l.type === "frames");
const lkey = (id) => page.locator(`#liveKb [data-k="${id}"]`);
const selecionar = async (...ids) => { await click("edSelNone", 60); for (let i = 0; i < ids.length; i++) await lkey(ids[i]).click(i ? { modifiers: ["Control"] } : {}); await wait(80); };
const cor = async (c) => { await page.locator(`#edSwatches [data-c="${c}"]`).click(); await wait(150); };
const pintadas = async (n, c) => Object.entries((await camada()).frames[n].keys).filter(([, v]) => v === c).map(([k]) => k).sort().join("");
// o nome da animação só se muda pelo texto (não há campo na tela): troca só o "name"
const batizar = async (nome) => setLive((await liveField()).replace(/"name": "[^"]*"/, `"name": ${JSON.stringify(nome)}`));
const arquivo = (f) => readFile_(`LiveModeGallery/${f}.k5live`);
// preto opaco também é tecla apagada (litKeys() da biblioteca conta o preto como brilho)
const coloridas = () => page.evaluate(() => [...document.querySelectorAll("#liveKb [data-k]")].filter((e) => { const g = e.style.getPropertyValue("--glow"); return g && g !== "transparent" && !g.startsWith("rgba(0,0,0,"); }).length);

// o que o serviço de live recebeu, byte a byte (.k5frames: 12 de cabeçalho + 382 por quadro)
const CELL = { Q: [1, 2], W: [2, 2], A: [1, 3], S: [2, 3], D: [3, 3], I: [8, 2], J: [7, 3], K: [8, 3], L: [9, 3], Space: [5, 5] };
const quadrosEnviados = () => page.evaluate(async () => {
  const b = new Uint8Array(await (await fetch("/__fs?p=live%2Fcurrent.k5frames")).arrayBuffer()), out = [];
  for (let o = 12; o + 382 <= b.length; o += 382) out.push(Array.from(b.slice(o, o + 382)));
  return out;
});
const tecla = (p, id) => { const [c, l] = CELL[id], o = 4 + 3 * (6 * c + l); return p.slice(o, o + 3).join(); };
const linear = (hex) => [1, 3, 5].map((i) => Math.floor(Math.pow(parseInt(hex.slice(i, i + 2), 16) / 255, 2.2) * 255 + 0.5)).join();
const acesas = (p) => { let n = 0; for (let o = 4; o + 2 < p.length; o += 3) if (p[o] | p[o + 1] | p[o + 2]) n++; return n; };

await fresh(); await liveTab();
check((await text("liveName")).includes("Onda de arco-íris"), "abre com o exemplo: " + (await text("liveName")));
check(await page.locator("#edCreate").isVisible(), "o exemplo é só fórmula: oferece criar a camada de quadros");

// ---- do zero: camada de quadros, tudo apagado, e desenha ----
await click("edCreate");
await cor("#000000"); await click("edFill", 500);
check(await until(async () => (await coloridas()) === 0), "preencher de preto dá uma tela limpa: " + (await coloridas()));
await selecionar("W", "A", "S", "D"); await cor("#ff3b30");
check((await pintadas(0, "#ff3b30")) === "ADSW" && (await text("edTarget")) === "4 teclas", "quadro 1: WASD vermelho");
check(await until(async () => (await coloridas()) === 4), "o preview acende as 4: " + (await coloridas()));

await click("edDup"); await click("edOff"); // as mesmas selecionadas
await selecionar("I", "J", "K", "L"); await cor("#0a84ff");
check((await pintadas(1, "#0a84ff")) === "IJKL" && (await pintadas(1, "#ff3b30")) === "", "quadro 2: só IJKL azul");
await click("edDup"); await click("edCopy"); // copia o 2 (já está no 3), cola o 1 no 3
await click("edPrev"); await click("edPrev"); await click("edCopy"); await click("edNext"); await click("edNext"); await click("edPaste");
let c = await camada();
check(c.frames.length === 3 && JSON.stringify(c.frames[2].keys) === JSON.stringify(c.frames[0].keys), "quadro 3 = cores coladas do 1");
check((await text("edIdx")) === "Quadro 3/3" && (await page.locator("#edStrip [data-frame]").count()) === 3, "tela mostra 3 quadros: " + (await text("edIdx")));

await page.click('[data-insp="layer"]');   // a interpolação mora nas propriedades da layer
await page.selectOption("#edInterp", "hold"); await wait(300);
await page.click('[data-insp="file"]');   // e o loop, nas do arquivo
await page.fill("#edDuration", "1"); await page.locator("#edDuration").press("Tab"); await wait(300);
await page.click('[data-insp="edit"]');
check((await doc()).duration === 1 && (await camada()).interp === "hold", "loop de 1 s, quadros segurados: " + (await toast()));

// pinta errado e desfaz
await wait(900);
const certo = await liveField();
await selecionar("Q"); await cor("#ffd60a");
check((await camada()).frames[2].keys.Q === "#ffd60a", "pintou a Q por engano");
await page.keyboard.press("Control+z"); await wait(300);
check((await liveField()) === certo, "Ctrl+Z volta exatamente");

// ---- salva na galeria ----
await batizar("Pisca duplo");
let msg = await guardar();
check(msg === "Salva: Pisca duplo", "salva na galeria: " + msg);
const original = await liveField();
check((await arquivo("Pisca duplo")) === original, "o arquivo é o texto da tela");
check((await gallery()).includes("Pisca duplo"), "cartão na galeria");
check((await world()).sends === null && !(await dirty()), "salvar não envia nem suja perfil");

// ---- manda ao teclado ----
msg = await enviar();
let w = await world();
check(w.playing && w.sends?.length === 1 && w.sends[0].fps === 30 && w.sends[0].frames === 30, "30 quadros a 30 fps: " + JSON.stringify(w.sends) + " " + msg);
let q = await quadrosEnviados();
check(q.length === 30 && acesas(q[0]) === 4 && tecla(q[0], "W") === linear("#ff3b30"), "1º trecho: WASD vermelho no teclado: " + tecla(q[0], "W"));
check(tecla(q[10], "I") === linear("#0a84ff") && tecla(q[10], "W") === "0,0,0" && acesas(q[10]) === 4, "2º trecho: IJKL azul: " + tecla(q[10], "I"));
check(q[20].join() === q[0].join(), "3º trecho repete o 1º");
check(await until(async () => (await text("liveSvc")) === "Tocando no teclado · 30 quadros a 30 fps"), "tela: " + (await text("liveSvc")));
await saveScreenshot(await page.screenshot(), "jornada-2-live.png");

// fecha o app com o live tocando
await reopen(); await liveTab();
check((await liveField()) === original && (await text("liveName")) === "· Pisca duplo", "o texto volta");
check(await until(async () => (await text("liveSvc")).startsWith("Tocando")), "reaberto, sabe que está tocando: " + (await text("liveSvc")));
check((await world()).sends.length === 1, "reabrir não reenvia");

// ---- reaproveita um exemplo e faz uma variação ----
const lava = await arquivo("lava");
await card("lava");
check(!(await modal()) && (await doc()).name === "Lava", "abrir o exemplo não pergunta (o atual está salvo)");
await selecionar("Space"); await cor("#ffffff"); // cria a camada de quadros sozinho
check((await camada())?.frames[0].keys.Space === "#ffffff", "variação: Espaço branco por cima da lava");
await batizar("Lava com espaço");
msg = await guardar();
check(msg === "Salva: Lava com espaço" && (await arquivo("lava")) === lava, "variação em arquivo novo, exemplo intacto: " + msg);
await enviar();
q = await quadrosEnviados();
check(q.length === 240 && q.every((p) => tecla(p, "Space") === "255,255,255"), "Espaço branco nos 240 quadros enviados");

// esquece de salvar um ajuste e clica em outra animação
await selecionar("Q"); await cor("#34c759");
const ajuste = await liveField();
await card("Pisca duplo");
check((await modal())?.includes("não está salva"), "pergunta antes de perder o ajuste");
await answer("Cancelar");
check((await liveField()) === ajuste && (await arquivo("Lava com espaço")) !== ajuste, "Cancelar mantém o texto sem gravar");
await card("Pisca duplo"); await answer("Salvar"); await wait(500);
check((await arquivo("Lava com espaço")) === ajuste && (await liveField()) === original, "Salvar grava a variação e abre a outra");
check((await list("LiveModeGallery")).length === 8, "6 exemplos + 2 minhas: " + (await list("LiveModeGallery")));

// ---- volta ao trabalho: aplicar um perfil para o live ----
await enviar();
await openTab("Perfil 1"); msg = await aplicar();
w = await world();
check(!w.playing && w.writes?.join() === "1032,1032,1032", "Aplicar para o live e grava: " + msg);
check((await readFile_("export/1-Perfil_1/RGB_COLOR.hex")) === (await readFile_("Profiles/Perfil 1/RGB_COLOR.hex")), "o perfil enviado é o salvo");
await liveTab();
check(await until(async () => (await text("liveSvc")).includes("nada tocando")) && (await page.locator("#liveStopKb").isDisabled()), "a aba mostra parado: " + (await text("liveSvc")));
// logo depois de aplicar, volta o live; um segundo Aplicar é recusado pelo intervalo e NÃO derruba o live
await enviar();
await openTab("Perfil 1"); msg = await aplicar();
w = await world();
check(msg.includes("Não aplicado") && w.playing && w.writes.length === 3, "Aplicar recusado mantém o live: " + msg);

// ---- BUG: dois cliques seguidos no editor viram um Desfazer só ----
// visual.md: só a pintura arrastando a cor é "uma edição só". Duplicar 2x e Desfazer 1x deveria deixar 4 quadros.
await liveTab(); await wait(900);
await page.click("#edDup"); await page.click("#edDup"); await wait(300);
check((await camada()).frames.length === 5, "duplicou duas vezes: " + (await camada()).frames.length);
await click("edUndo");
check((await camada()).frames.length === 4, "BUG: um Desfazer depois de dois Duplicar deveria tirar só um quadro (ficaram " + (await camada()).frames.length + ", esperado 4)");
