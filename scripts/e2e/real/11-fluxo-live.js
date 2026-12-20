// Jornada no Live mode: montar uma animação no editor de quadros, salvar na galeria, mandar ao teclado,
// fechar o app, parar, reabrir da galeria, enviar arquivo e Aplicar um perfil com o live tocando.
const frames = () => page.locator("#edStrip [data-frame]").count();
const doc = async () => JSON.parse(await liveField());
// o setInputFiles do dev-browser corrompe o conteúdo: monta o File dentro da página
const upload = (name, content) => page.evaluate(([n, c]) => { const i = document.getElementById("liveFile"), d = new DataTransfer(); d.items.add(new File([c], n)); i.files = d.files; i.dispatchEvent(new Event("change")); }, [name, content]);
const quadros = async () => (await doc()).layers.find((l) => l.type === "frames");
const sw = async (cor) => { await page.locator(`#edSwatches [data-c="${cor}"]`).click(); await wait(250); };
const lkey = (id) => page.locator(`#liveKb [data-k="${id}"]`);

await fresh(); await liveTab();
await setLive(JSON.stringify({ format: "k500gui-livemode", version: 1, name: "Meu pisca", fps: 10, duration: 1, layers: [{ type: "frames", name: "quadros", frames: [{ t: 0, keys: {} }] }] }));
check((await frames()) === 1, "começa com um quadro");

// quadro 1: WASD vermelho
await lkey("W").click();
for (const k of ["A", "S", "D"]) await lkey(k).click({ modifiers: ["Control"] });
await sw("#ff3b30");
check(Object.keys((await quadros()).frames[0].keys).length === 4, "WASD pintado no quadro 1");

// quadro 2: duplica e pinta de azul; quadro 3: tudo branco
await click("edDup");
await sw("#0a84ff");
await click("edDup");
await click("edFill");
await sw("#ffffff");
let q = await quadros();
check(q.frames.length === 3 && q.frames[0].keys.W === "#ff3b30" && q.frames[1].keys.W === "#0a84ff", "cada quadro com a sua cor: " + JSON.stringify(q.frames.map((f) => f.keys.W)));

// desfazer e refazer
await click("edUndo");
await click("edRedo");
check((await quadros()).frames.length === 3, "desfazer/refazer mantém os 3 quadros");

// excluir e recriar; loop menor que o último quadro é recusado
await click("edDel");
check((await frames()) === 2, "excluiu um quadro");
await click("edUndo");
const dur = (await doc()).duration;
await page.click('[data-insp="file"]');   // o loop mora nas propriedades do arquivo
await page.fill("#edDuration", "0.1"); await page.locator("#edDuration").press("Tab"); await wait(400);
check((await doc()).duration === dur, "loop curto demais não é aceito: " + (await toast()));
await page.fill("#edDuration", "2"); await page.locator("#edDuration").press("Tab"); await wait(400);
await page.click('[data-insp="edit"]');
check((await doc()).duration === 2, "loop novo vale");

// salva, manda ao teclado, fecha e reabre o app
const pronto = await liveField();
await click("liveSave", 600);
check((await readFile_("LiveModeGallery/Meu pisca.k5live")) === pronto, "o arquivo salvo é o texto da tela");
check((await gallery()).includes("Meu pisca"), "aparece na galeria");
await click("liveSend", 1500);
let w = await world();
check(w.playing && w.sends?.length === 1 && w.sends[0].fps === 10 && w.sends[0].frames === 20 && w.sends[0].litFirst === 61, "teclado recebeu 20 quadros, todas as teclas no 1º (o branco do quadro 3 vale para trás): " + JSON.stringify(w.sends));
await reopen(); await liveTab(); await wait(800);
check((await liveField()) === pronto, "o texto volta ao reabrir");
check((await text("liveSvc")).startsWith("Tocando"), "reaberto, mostra que está tocando: " + (await text("liveSvc")));
check(!(await page.locator("#liveStopKb").isDisabled()), "Parar habilitado");
await click("liveStopKb", 700);
check(!(await world()).playing && (await page.locator("#liveStopKb").isDisabled()), "parou");

// abre um exemplo (o texto está salvo, não pergunta) e volta para a minha
await card("lava");
check(!(await modal()) && (await doc()).name === "Lava", "abre o exemplo sem perguntar");
await card("Meu pisca");
check((await liveField()) === pronto, "minha animação volta igual");

// mexe, tenta enviar um arquivo por cima: pergunta; Descartar troca e a galeria fica intacta
await lkey("Q").click(); await sw("#34c759");
await upload("externo.k5live", animation("externo", "return [0,255,0];"));
await wait(600);
check((await modal())?.includes("não está salva"), "enviar arquivo pergunta antes de trocar");
await answer("Descartar");
check((await doc()).name === "externo", "o arquivo enviado entrou");
check((await readFile_("LiveModeGallery/Meu pisca.k5live")) === pronto, "a galeria não mudou ao descartar");

// envia a externa e aplica um perfil: o live para e não volta
await click("liveSend", 1500);
check((await world()).playing, "externa tocando");
await openTab("Perfil 1"); await click("apply", 900);
w = await world();
check(!w.playing && w.writes?.length === 3, "Aplicar para o live e grava: " + (await toast()));
await liveTab(); await wait(500);
check((await text("liveSvc")).includes("nada tocando"), "a aba mostra que parou: " + (await text("liveSvc")));
