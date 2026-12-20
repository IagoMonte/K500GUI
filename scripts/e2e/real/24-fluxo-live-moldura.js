// Moldura do Live mode (estilo editor de vídeo): regiões, divisores com o mouse de verdade, abas e seções do inspetor, e tudo lembrado ao reabrir.
await fresh();
await liveTab();
const box = (id) => page.locator("#" + id).boundingBox();
const topo = await box("liveTop"), esq = await box("livePanelL"), prev = await box("livePreview"), dir = await box("livePanelR"), time = await box("liveTimeline");
check(topo && esq && prev && dir && time, "as cinco regiões existem");
check(esq.x < prev.x && prev.x < dir.x, "galeria à esquerda, preview no meio, inspetor à direita");
check(time.y > prev.y + prev.height - 5 && time.y > dir.y, "a timeline fica embaixo");
const win = await page.evaluate(() => innerHeight);
check(Math.abs(time.y + time.height - win) < 4, "a moldura chega ao fim da janela: " + (time.y + time.height) + " de " + win);
await saveScreenshot(await page.screenshot(), "live-moldura.png");
// arrasta o divisor do inspetor 120px para a esquerda
const sp = await box("livePanelR");
const div = await page.locator('[data-split="R"]').boundingBox();
await page.mouse.move(div.x + 2, div.y + 100); await page.mouse.down();
await page.mouse.move(div.x - 118, div.y + 100, { steps: 6 }); await page.mouse.up(); await wait(300);
const dir2 = await box("livePanelR");
check(dir2.width > sp.width + 100, "o inspetor ficou mais largo: " + sp.width + " -> " + dir2.width);
// aba Arquivo mostra o texto; Editar volta às ferramentas
await page.click('[data-insp="file"]'); await wait(200);
check(await page.locator("#liveText").isVisible() && !(await page.locator("#edColor").isVisible()), "aba Arquivo");
await page.click('[data-insp="edit"]'); await wait(200);
check(await page.locator("#edColor").isVisible(), "aba Editar");
// acordeão: só o primeiro cartão começa aberto; abrir o Gradiente recolhe a Cor, e clicar de novo recolhe o Gradiente
check(!(await page.locator("#edGradBar").isVisible()) && (await page.locator("#edColor").isVisible()), "só a Cor começa aberta");
await page.locator("#edGrad > :first-child").click(); await wait(200);
check((await page.locator("#edGradBar").isVisible()) && !(await page.locator("#edSwatches").isVisible()), "abrir o Gradiente recolhe a Cor");
await page.locator("#edGrad > :first-child").click(); await wait(200);
check(!(await page.locator("#edGradBar").isVisible()), "Gradiente recolhido");
// lembrado ao reabrir
await reopen(); await liveTab();
const dir3 = await box("livePanelR");
check(Math.abs(dir3.width - dir2.width) < 3, "a largura do inspetor foi lembrada: " + dir3.width);
check(!(await page.locator("#edGradBar").isVisible()), "a seção recolhida continua recolhida");
