// E2E da aba Live mode (visual.md §4): troca de vista, animação, play/pause, cursor, erros do arquivo e envio de arquivo.
// Placeholder trocado por scripts/live-e2e.sh: __URL__.
const URL = "__URL__";
const page = await browser.getPage("e2e-livemode");
await page.setViewportSize({ width: 1280, height: 720 });
await page.emulateMedia({ colorScheme: "dark" });
await page.goto(URL);
await page.waitForSelector("#kb .key");
// O texto do .k5live mora na aba Arquivo do inspetor: quem escreve nele precisa que ela esteja aberta, e depois a aba volta para Editar.
{
  const fill = page.fill.bind(page), click = page.click.bind(page);
  page.fill = async (sel, ...a) => {
    if (sel !== "#liveText") return fill(sel, ...a);
    const ja = await page.locator("#liveText").isVisible();
    if (!ja) await click('[data-insp="file"]');
    try { return await fill(sel, ...a); } finally { if (!ja) await click('[data-insp="edit"]'); }
  };
}
let failed = 0;
const SAMPLE = await page.evaluate(() => document.getElementById("liveText").value);   // o exemplo que o app carrega
const check = (ok, msg) => { if (!ok) { console.error("FALHA e2e live mode: " + msg); failed++; } };
const shown = (id) => page.evaluate((i) => getComputedStyle(document.getElementById(i)).display !== "none", id);
const litKeys = () => page.evaluate(() => [...document.querySelectorAll("#liveKb [data-k]")].filter((e) => e.style.getPropertyValue("--glow") && e.style.getPropertyValue("--glow") !== "transparent").length);
const clock = () => page.evaluate(() => document.getElementById("liveClock").textContent);
const setText = async (text) => { await page.fill("#liveText", text); await page.waitForTimeout(450); };

check(await shown("profileView") && !(await shown("liveView")), "começa na vista dos perfis");
await page.click("#liveTab");
check(!(await shown("profileView")) && await shown("liveView") && !(await shown("ledBar")), "a aba troca de vista (some o rodapé de LED)");
check((await page.evaluate(() => document.getElementById("liveTab").className.includes("font-semibold"))), "a aba Live mode fica ativa");
check((await page.evaluate(() => document.querySelector("#tabs .tab").className.includes("font-semibold"))) === false, "o perfil deixa de parecer ativo");

// o exemplo carregado anima o teclado virtual
await page.waitForTimeout(500);
check((await litKeys()) > 20, "o exemplo acende o teclado virtual");
await saveScreenshot(await page.screenshot(), "livemode.png");


// pausar congela o relógio; reproduzir volta a andar
await page.click("#livePlay");
check((await page.evaluate(() => document.getElementById("livePlay").textContent)) === "Reproduzir", "o botão vira Reproduzir");
const c1 = await clock(); await page.waitForTimeout(400);
check((await clock()) === c1, "pausado, o relógio não anda");
await page.click("#livePlay"); await page.waitForTimeout(400);
check((await clock()) !== c1, "tocando, o relógio anda");

// cursor: arrastar para o meio do loop (duration 4 s)
await page.click("#livePlay");
await page.evaluate(() => { const e = document.getElementById("liveTime"); e.value = 500; e.dispatchEvent(new Event("input", { bubbles: true })); });
check((await clock()).startsWith("2.00 / 4.00"), "o cursor leva ao meio do loop: " + (await clock()));

// arquivo inválido: erro à vista e o último modo válido continua na tela
await setText("{isto nao e json");
check(await shown("liveErrors"), "arquivo inválido mostra os erros");
check((await page.evaluate(() => document.getElementById("liveErrors").textContent)).includes("JSON"), "a mensagem diz que não é JSON");
check((await litKeys()) > 20, "o último modo válido continua desenhado");

// fórmula com erro: camada e tecla aparecem, as outras teclas seguem
const bad = (code) => JSON.stringify({ format: "k500gui-livemode", version: 1, name: "ruim", fps: 30, duration: 4, layers: [{ type: "formula", name: "minha", code }] });
await setText(bad('if (id === "W") throw new Error("boom"); return [200, 50, 50];'));
await page.click("#livePlay"); await page.click("#livePlay"); await page.waitForTimeout(150);
const errs = await page.evaluate(() => document.getElementById("liveErrors").textContent);
check(errs.includes("minha") && errs.includes("tecla W") && errs.includes("boom"), "o erro mostra camada, tecla e mensagem: " + errs);
check((await litKeys()) >= 50, "só a tecla com erro apaga");
await saveScreenshot(await page.screenshot(), "livemode-erro.png");

// enviar arquivo: o conteúdo vai para o campo de texto e é aplicado
const ok = JSON.stringify({ format: "k500gui-livemode", version: 1, name: "enviado", fps: 30, duration: 2, layers: [{ type: "formula", name: "tudo azul", code: "return [0, 80, 255];" }] });
// (o sandbox do dev-browser não tem fs: o File real é montado no navegador e dispara o mesmo onchange do input)
await page.evaluate((text) => {
  const dt = new DataTransfer();
  dt.items.add(new File([text], "enviado.k5live", { type: "text/plain" }));
  const input = document.getElementById("liveFile");
  input.files = dt.files;
  input.dispatchEvent(new Event("change", { bubbles: true }));
}, ok);
await page.waitForTimeout(400);
check((await page.evaluate(() => document.getElementById("liveText").value)).includes("tudo azul"), "o arquivo enviado vai para o campo de texto");
check((await page.evaluate(() => document.getElementById("liveName").textContent)).includes("enviado"), "o nome do modo enviado aparece");
check(!(await shown("liveErrors")), "arquivo válido limpa os erros");


// ---- editor de quadros (sem código) ----
const pisca = JSON.stringify({ format: "k500gui-livemode", version: 1, name: "pisca", fps: 30, duration: 2, layers: [{ type: "frames", name: "wasd", interp: "linear",
  frames: [{ t: 0, keys: { W: "#000000" } }, { t: 1, keys: { W: "#ff0000" } }, { t: 2, keys: { W: "#000000" } }] }] });
const modeOf = () => page.evaluate(() => JSON.parse(document.getElementById("liveText").value));
const chips = () => page.evaluate(() => document.querySelectorAll("#edStrip [data-frame]").length);
const idx = () => page.evaluate(() => document.getElementById("edIdx").textContent);
const toastText = () => page.evaluate(() => document.getElementById("toast").textContent);
await setText(pisca);
check((await chips()) === 3 && (await idx()) === "Quadro 1/3", "o editor mostra os 3 quadros do arquivo: " + (await chips()));
check(!(await shown("edEmpty")), "com camada de quadros não mostra o aviso de camada vazia");

// pintar: selecionar uma tecla no teclado virtual e escolher a cor
await page.click('#liveKb [data-k="Q"]');
check((await page.evaluate(() => document.getElementById("edTarget").textContent)) === "Q", "a tecla selecionada aparece no alvo");
await page.click('#edSwatches [data-c="#34c759"]');
let m = await modeOf();
check(m.layers[0].frames[0].keys.Q === "#34c759", "pintar grava a cor SÓ no quadro atual: " + JSON.stringify(m.layers[0].frames[0].keys));
check(!("Q" in m.layers[0].frames[1].keys), "os outros quadros não mudam");
check(await page.evaluate(() => !!document.querySelector('#liveKb [data-k="Q"] [data-dot]:not([style*="none"])')), "a tecla com cor própria ganha a marca no quadro");
// brilho (logo em seguida: conta como a mesma edição no histórico)
await page.evaluate(() => { const e = document.getElementById("edBri"); e.value = 50; e.dispatchEvent(new Event("input", { bubbles: true })); });
m = await modeOf();
check(m.layers[0].frames[0].keys.Q === "#1a642d", "brilho 50% escurece a cor aplicada: " + m.layers[0].frames[0].keys.Q);

// quadro novo: entra depois do atual, já com o que a camada mostra, e vira o quadro atual
await page.waitForTimeout(900);
await page.click("#edNew");
check((await chips()) === 4 && (await idx()) === "Quadro 2/4", "Novo quadro cria o 2/4: " + (await idx()));
m = await modeOf();
check(m.layers[0].frames[1].keys.Q === "#1a642d", "o quadro novo começa igual ao anterior (Q mantém a cor)");
check(Math.abs(m.layers[0].frames[1].t - 0.5) < 0.01, "cai no meio entre o 0 e o 1 s: " + m.layers[0].frames[1].t);

// desfazer pelo botão e pelo teclado (a cor + brilho valem uma edição só)
await page.click("#edUndo");
check((await chips()) === 3, "Desfazer tira o quadro novo");
await page.click("#liveKbWrap", { position: { x: 3, y: 3 } });   // foco fora dos campos
await page.keyboard.press("Control+z");
m = await modeOf();
check(!("Q" in m.layers[0].frames[0].keys), "Ctrl+Z desfaz a pintura inteira (cor e brilho juntos)");
await page.click("#edRedo");
check((await modeOf()).layers[0].frames[0].keys.Q === "#1a642d", "Refazer devolve a pintura");

// gradiente horizontal em todas as teclas (no quadro 1: depois de desfazer o quadro atual continua o 2)
await page.click('#edStrip [data-frame="0"]');
await page.click("#edSelNone");
await page.locator("#edGradStops button").nth(0).click(); await page.fill("#edGradColor", "#ff0000");
await page.locator("#edGradStops button").nth(1).click(); await page.fill("#edGradColor", "#0000ff");
await page.fill("#edGradAngleN", "0"); await page.press("#edGradAngleN", "Tab");
m = await modeOf();
const k0 = m.layers[0].frames[0].keys;
check(Object.keys(k0).length > 55, "o gradiente pinta todas as teclas: " + Object.keys(k0).length);
check(k0["`"] === "#ff0000" || k0["Q"] > k0["P"], "o gradiente vai da cor inicial à final");
check(k0["Q"] !== k0["P"], "as pontas do gradiente são diferentes");

// ferramentas na seleção: apagar e voltar a interpolar
await page.click('#liveKb [data-k="W"]');
await page.click("#edOff");
check((await modeOf()).layers[0].frames[0].keys.W === "#000000", "Apagar pinta de preto");
await page.click("#edClear");
check(!("W" in (await modeOf()).layers[0].frames[0].keys), "Voltar a interpolar tira a cor própria");

// copiar e colar entre quadros
await page.click("#edNext");
await page.click("#edCopy"); await page.click("#edPrev");
await page.click("#edNext"); await page.click("#edPaste");
check((await idx()) === "Quadro 2/3", "navegar com ◀ ▶");

// tempo do quadro e excluir
await page.fill("#edTime", "1.5"); await page.dispatchEvent("#edTime", "change");
m = await modeOf();
check(m.layers[0].frames.some((f) => f.t === 1.5), "mudar o Tempo move o quadro: " + JSON.stringify(m.layers[0].frames.map((f) => f.t)));
const antes = await chips();
await page.click("#edDel");
check((await chips()) === antes - 1, "Excluir tira o quadro");
await saveScreenshot(await page.screenshot(), "livemode-editor.png");

// texto inválido: o editor recusa editar (para não apagar o que o usuário digita) e avisa
await setText("{texto quebrado");
await page.click("#edNew");
check((await toastText()).includes("erros"), "com o texto inválido o editor avisa em vez de editar: " + (await toastText()));
check((await page.evaluate(() => document.getElementById("liveText").value)) === "{texto quebrado", "o texto digitado não é sobrescrito");

// arquivo só com fórmula: o editor oferece criar a camada de quadros, e pintar também cria
await setText(JSON.stringify({ format: "k500gui-livemode", version: 1, name: "so formula", fps: 30, duration: 2, layers: [{ type: "formula", name: "f", code: "return [10, 10, 10];" }] }));
check(await shown("edEmpty"), "arquivo sem camada de quadros mostra o aviso");
await page.click("#edCreate");
check((await chips()) === 1 && (await modeOf()).layers.length === 2, "Criar camada de quadros adiciona a camada sem perder a fórmula");

// janela estreita (< 900 px): o preview e o arquivo empilham em coluna única e nada estoura na horizontal
await page.setViewportSize({ width: 700, height: 900 });
await page.waitForTimeout(200);
check(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), "vista estreita sem rolagem horizontal");
await page.click('[data-insp="file"]'); await page.waitForTimeout(150);   // o texto do arquivo mora na aba Arquivo do inspetor
check(await page.evaluate(() => { const a = document.getElementById("liveKbWrap").getBoundingClientRect(), b = document.getElementById("liveText").getBoundingClientRect(); return b.top >= a.bottom; }), "vista estreita: o arquivo vem abaixo do teclado");
await saveScreenshot(await page.screenshot(), "livemode-estreito.png");
await page.setViewportSize({ width: 1280, height: 720 });

// Teclado: Enviar traduz o modo e manda ao serviço; Parar solta o teclado; erros e arquivo inválido nunca passam calados
const svcText = () => page.evaluate(() => document.getElementById("liveSvc").textContent);
const calls = () => page.evaluate(() => (window.__live || []).length);
await setText(SAMPLE);
await page.waitForTimeout(300);
check((await svcText()).includes("fora do ar"), "serviço desligado: a aba diz que abre ao enviar: " + (await svcText()));
check(await page.evaluate(() => document.getElementById("liveStopKb").disabled), "Parar fica desabilitado sem nada tocando");
await page.click("#liveSend");
await page.waitForFunction(() => document.getElementById("liveSvc").textContent.includes("Tocando"), null, { timeout: 5000 });
const kbSent = await page.evaluate(() => window.__live[0]);
check(kbSent.size === "60%" && kbSent.fps === 30 && kbSent.n === 120, "envia o tamanho, o fps e duration x fps quadros: " + JSON.stringify({ s: kbSent.size, f: kbSent.fps, n: kbSent.n }));
check(Object.values(kbSent.first).length > 20 && Object.values(kbSent.first).every((c) => c.length === 3 && c.every((v) => Number.isInteger(v) && v >= 0 && v <= 255)), "o quadro 0 tem cores [r,g,b] inteiras por tecla acesa");
check((await svcText()).includes("120 quadros a 30 fps"), "a aba mostra o que está tocando: " + (await svcText()));
check(!(await page.evaluate(() => document.getElementById("liveStopKb").disabled)), "Parar habilita com o live tocando");
await saveScreenshot(await page.screenshot(), "livemode-teclado.png");
await page.click("#liveStopKb");
await page.waitForFunction(() => document.getElementById("liveSvc").textContent.includes("nada tocando"), null, { timeout: 5000 });
check(await page.evaluate(() => window.__stops === 1), "Parar chama o serviço uma vez");
// o clique na bandeja muda o estado fora do app: a aba acompanha sozinha (consulta periódica)
await page.evaluate(() => { window.__svc = { running: true, state: "playing", frames: 7, fps: 10, sent: 3, error: "" }; });
await page.waitForFunction(() => document.getElementById("liveSvc").textContent.includes("7 quadros a 10 fps"), null, { timeout: 4000 });
// falha do envio: o motivo exato aparece em vermelho, sem sumir
await page.evaluate(() => { window.__liveFail = "o live roda fora do app e precisa da regra udev permanente"; });
const kbAntes = await calls();
await page.click("#liveSend");
await page.waitForFunction(() => document.getElementById("liveSvc").textContent.includes("regra udev permanente"), null, { timeout: 5000 });
check(await page.evaluate(() => getComputedStyle(document.getElementById("liveSvc")).color === "rgb(255, 107, 107)"), "o erro do envio sai na cor de perigo");
check((await calls()) === kbAntes, "envio recusado não conta como enviado");
await page.evaluate(() => { window.__liveFail = ""; });
// arquivo inválido ou fórmula quebrada: nada é enviado e o motivo aparece
const kbEnvios = await calls();
await setText("{texto quebrado");
await page.click("#liveSend");
check((await svcText()).includes("Corrija o arquivo") && (await calls()) === kbEnvios, "texto inválido: recusa antes de enviar: " + (await svcText()));
await setText(JSON.stringify({ format: "k500gui-livemode", version: 1, name: "quebrado", fps: 30, duration: 1, layers: [{ type: "formula", name: "minha", code: "throw new Error('boom');" }] }));
await page.click("#liveSend");
await page.waitForFunction(() => document.getElementById("liveSvc").textContent.includes("nada foi enviado"), null, { timeout: 5000 });
check((await svcText()).includes("boom") && (await calls()) === kbEnvios, "fórmula com erro: recusa e mostra o erro: " + (await svcText()));

// voltar para um perfil restaura a vista dos perfis
await page.click("#tabs .tab >> nth=0");
check(await shown("profileView") && !(await shown("liveView")) && await shown("ledBar"), "clicar num perfil volta à vista dos perfis");
if (failed) throw new Error(failed + " asserções falharam");
console.log("e2e live mode ok");
