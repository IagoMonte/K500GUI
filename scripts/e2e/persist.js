// E2E da persistência (visual.md §4). __URL__ é trocado por scripts/persist-e2e.sh.
const URL = "__URL__";
const page = await browser.getPage("e2e-persist");
const errors = []; page.on("pageerror", (e) => errors.push(e.message));
await page.setViewportSize({ width: 1280, height: 800 });
await page.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
await page.goto(URL);
await page.evaluate(() => localStorage.clear());
const reload = async () => { await page.goto(URL); await page.waitForSelector("#kb .key"); };
await reload();
let failed = 0;
const check = (ok, msg) => { if (!ok) { console.error("FALHA e2e persistência: " + msg); failed++; } };
const disk = () => page.evaluate(() => window.__disk());
const saved = async (name) => (await disk()).profiles.find((p) => p.name === name);
const tab = (name) => page.locator("#tabs .tab", { hasText: new RegExp("^" + name + "×?$") });
const active = () => page.evaluate(() => [...document.querySelectorAll("#tabs .tab")].find((t) => t.className.includes("font-semibold")).textContent.replace("×", ""));
const paint = async (n) => { await page.locator("#swatches .sw").nth(n).click(); };
const modal = () => page.evaluate(() => document.getElementById("permModal").classList.contains("flex"));
const answer = async (label) => { await page.locator("#permBtns button", { hasText: new RegExp("^" + label + "$") }).click(); await page.waitForTimeout(150); };
const dirty = () => page.evaluate(() => document.getElementById("dirty").textContent);

// mudança não salva sobrevive a fechar, sem virar salva
await paint(5);
check((await dirty()) === "Alterações não salvas", "marca o rascunho");
await reload();
check((await dirty()) === "Alterações não salvas" && (await saved("Perfil 1")).led.color === "#ff3b30", "o rascunho voltou e o salvo não mudou");
check((await disk()).session.draft.led.color === "#0a84ff", "a sessão guarda o rascunho");

// Aplicar não salva
await page.click("#apply"); await page.waitForTimeout(150);
check((await disk()).applied.at(-1).led.color === "#0a84ff" && (await saved("Perfil 1")).led.color === "#ff3b30", "Aplicar manda ao teclado sem salvar");

// sair do perfil com rascunho pergunta; Cancelar fica
await tab("Jogos").click();
check(await modal(), "trocar de perfil pergunta");
await saveScreenshot(await page.screenshot(), "persist-pergunta.png");
await answer("Cancelar");
check((await active()) === "Perfil 1" && (await dirty()) !== "", "Cancelar mantém o rascunho");
// a aba Live mode não pergunta
await page.click("#liveTab");
check(!(await modal()), "Live mode não pergunta");
await tab("Perfil 1").click();
check(!(await modal()), "voltar ao próprio perfil não pergunta");
// + Perfil também pergunta; Descartar volta ao salvo e cria o novo já salvo
await tab("\\+ Perfil").click();
check(await modal(), "+ Perfil pergunta");
await answer("Descartar");
check((await active()) === "Perfil 4" && !!(await saved("Perfil 4")) && (await saved("Perfil 1")).led.color === "#ff3b30", "o novo nasce salvo e o descartado não muda");
// Salvar pela pergunta
await paint(1);
await tab("Jogos").click(); await answer("Salvar");
check((await active()) === "Jogos" && (await saved("Perfil 4")).led.color === "#ff9500", "Salvar grava e troca de perfil");

// Salvar, Redefinir e Aplicar e salvar
await paint(3); await page.keyboard.press("Escape"); await page.click("#save"); await page.waitForTimeout(150);
check((await saved("Jogos")).led.color === "#34c759" && (await dirty()) === "", "Salvar grava");
await paint(4); await page.click("#reset");
check((await dirty()) === "", "Redefinir volta ao último salvo");
await paint(6); await page.click("#applySave"); await page.waitForTimeout(200);
check((await saved("Jogos")).led.color === "#bf5af2" && (await disk()).applied.at(-1).led.color === "#bf5af2", "Aplicar e salvar faz os dois");

// abas, layout e aba aberta voltam
await page.locator("#sizeSeg button", { hasText: "65%" }).click();
await reload();
check((await active()) === "Jogos" && (await dirty()) === "", "volta na aba que estava");
check((await disk()).session.size === "65%", "o layout fica na sessão, sem virar mudança de perfil");

// live mode: o texto (mesmo quebrado) volta; galeria com os exemplos; salvar e abrir
await page.click("#liveTab"); await page.waitForTimeout(300);
const cards = () => page.evaluate(() => [...document.querySelectorAll("#liveGallery [data-file]")].map((b) => b.dataset.file));
check((await cards()).length === 6 && (await cards()).includes("lava"), "a galeria traz os exemplos: " + (await cards()));
await saveScreenshot(await page.screenshot(), "persist-galeria.png");
const field = () => page.inputValue("#liveText");
await page.fill("#liveText", "{meio digitado");
await reload();
check((await field()) === "{meio digitado", "o texto do live mode volta como estava");
await page.click("#liveTab"); await page.waitForTimeout(300);
await page.locator('#liveGallery [data-file="lava"]').click();
check(await modal(), "trocar um texto não salvo pergunta");
await answer("Descartar");
check((await field()) === (await disk()).gallery.lava, "o cartão abre a animação no editor");
const anim = (name, code) => JSON.stringify({ format: "k500gui-livemode", version: 1, name, fps: 30, duration: 2, layers: [{ type: "formula", name: "c", code }] });
await page.fill("#liveText", anim("minha", "return [0,0,255];")); await page.click("#liveSave"); await page.waitForTimeout(200);
check((await cards()).includes("minha"), "a salva entra na galeria");
await page.fill("#liveText", anim("lava", "return [1,2,3];")); await page.click("#liveSave"); await page.waitForTimeout(200);
const antes = (await disk()).gallery.lava;
check(antes !== anim("lava", "return [1,2,3];"), "não substitui outra animação sem confirmar");
await answer("Substituir");
check((await disk()).gallery.lava === anim("lava", "return [1,2,3];"), "Substituir grava por cima");

// apagar perfil: pede confirmação, leva o rascunho junto e nunca deixa o app sem perfil
const del = () => page.locator("#tabs [data-del]");
const profiles = async () => (await disk()).profiles.map((p) => p.name).join();
await tab("Trabalho").click();
await paint(2);
await del().click();
check(await modal(), "apagar pede confirmação");
await saveScreenshot(await page.screenshot(), "persist-apagar.png");
await answer("Cancelar");
check((await profiles()).includes("Trabalho") && (await dirty()) !== "", "Cancelar não apaga nem descarta");
await page.locator("#kb .key").first().click();
await del().click();
check(await modal(), "com tecla selecionada o × também responde no primeiro clique");
await answer("Apagar");
check(!(await profiles()).includes("Trabalho") && (await disk()).session.draft === null, "apaga o perfil e o rascunho dele: " + (await profiles()));
await reload();
check((await tab("Trabalho").count()) === 0 && (await dirty()) === "", "não volta ao reabrir");
while ((await del().count()) > 0) { await del().click(); await answer("Apagar"); }
check((await disk()).profiles.length === 1, "o último perfil não tem como apagar");

check(errors.length === 0, "sem erros na página: " + errors.join("; "));
if (failed) throw new Error(failed + " asserções falharam");
console.log("e2e persistência ok");
