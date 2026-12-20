// Seleção de quadros (Shift/Ctrl+clique), Duplicar em bloco, Preencher (interpola, até igualar a maior layer e depois N) e rolagem da faixa, com o mouse de verdade.
await fresh();
await liveTab();
await page.click("#liveNew"); await wait(500);
const quadros = async () => JSON.parse(await liveField()).layers[0].frames;
const cores = async () => (await quadros()).map((f) => f.keys.Q ?? "-");
const tempos = async () => (await quadros()).map((f) => f.t);
await page.locator('#liveKb [data-k="Q"]').click();
await page.locator("#edSwatches > *").nth(0).click(); await wait(250);       // quadro 1: vermelho
await page.click("#edNew"); await wait(300);
await page.locator("#edSwatches > *").nth(5).click(); await wait(250);       // quadro 2: azul
check((await cores()).join() === "#ff3b30,#0a84ff", "dois quadros: " + (await cores()));
await page.locator("#edStrip").scrollIntoViewIfNeeded(); await wait(200);
const mini = (i) => page.locator("#edStrip button").nth(i);
// seleciona os dois (clique + Shift+clique) e repete o padrão
await mini(0).click(); await mini(1).click({ modifiers: ["Shift"] }); await wait(200);
check((await text("edDup")) === "Duplicar 2", "o botão diz quantos: " + (await text("edDup")));
await page.click("#edDup"); await wait(400);
check((await cores()).join() === "#ff3b30,#0a84ff,#ff3b30,#0a84ff", "A B A B: " + (await cores()));
check((await page.locator('#edStrip button[aria-pressed="true"]').count()) === 2, "as cópias ficam selecionadas");
// Excluir com as 2 cópias selecionadas: pede confirmação e apaga as duas
check((await text("edDel")) === "Excluir 2", "o botão diz quantos: " + (await text("edDel")));
await page.click("#edDel"); await wait(300);
check((await modal())?.includes("Excluir 2"), "aviso antes de apagar vários: " + (await modal()));
await answer("Cancelar");
check((await quadros()).length === 4, "Cancelar não apaga");
await page.click("#edDel"); await wait(300); await answer("Excluir");
check((await quadros()).length === 2, "apagou as duas cópias: " + (await quadros()).length);
await page.click("#edUndo"); await wait(300);
check((await quadros()).length === 4, "Desfazer devolve as duas de uma vez");
await page.click("#edUndo"); await wait(300);
check((await quadros()).length === 2, "e outro Desfazer volta aos dois");
// preencher: 3 quadros interpolados entre o vermelho e o azul
await mini(0).click(); await mini(1).click({ modifiers: ["Shift"] }); await wait(150);
await openCard("edFrameTools");
await page.fill("#edFillN", "3"); await page.click("#edFillFrames"); await wait(400);
const c = await cores();
check(c.length === 5 && c[0] === "#ff3b30" && c[4] === "#0a84ff", "5 quadros: " + c);
check(c[2] !== c[0] && c[2] !== c[4], "o do meio é uma mistura: " + c[2]);
await page.click("#edUndo"); await wait(300);
// uma segunda layer maior (8 quadros): o Preencher da curta passa a igualar a maior
await page.click("#edLayerNew"); await wait(300);
for (let i = 0; i < 7; i++) { await page.click("#edNew"); await wait(120); }
check((await page.locator("#edStrip button").count()) === 8, "a layer nova tem 8 quadros");
await page.locator("#edLayerList [role=listitem]", { hasText: "quadros" }).click(); await wait(300);
check((await text("edFillFrames")) === "Preencher +6", "a curta (2) falta 6 para a maior (8): " + (await text("edFillFrames")));
await page.fill("#edFillN", "9"); await mini(0).click(); await wait(150);
await page.click("#edFillFrames"); await wait(400);
check((await quadros()).length === 8, "igualou a maior: " + (await quadros()).length);
const fr = async (i) => JSON.parse(await liveField()).layers[i].frames.map((f) => f.t);
check(JSON.stringify(await fr(0)) === JSON.stringify(await fr(1)), "mesmos instantes e mesma duração da maior: " + (await fr(0)) + " | " + (await fr(1)));
check((await text("edFillFrames")) === "Preencher +9", "agora usa o N do campo: " + (await text("edFillFrames")));
await page.click("#edFillFrames"); await wait(400);
check((await quadros()).length === 17, "e preenche N (9) no total: " + (await quadros()).length);
// a faixa rola com a roda do mouse
const faixa = await page.locator("#edStrip").boundingBox();
await page.mouse.move(faixa.x + faixa.width / 2, faixa.y + faixa.height / 2);
const antes = await page.evaluate(() => document.getElementById("edStrip").scrollLeft);
await page.mouse.wheel(0, 400); await wait(300);
const depois = await page.evaluate(() => document.getElementById("edStrip").scrollLeft);
check(depois > antes, "a roda rola a faixa na horizontal: " + antes + " -> " + depois);
await saveScreenshot(await page.screenshot(), "live-preencher.png");
const t = await tempos();
check(t.every((v, i) => i === 0 || v >= t[i - 1]), "tempos em ordem: " + t);
