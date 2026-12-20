// Reordenar quadros arrastando as miniaturas com o mouse de verdade: o conteúdo muda de lugar, os tempos ficam, Desfazer volta.
await fresh();
await liveTab();
await page.click("#liveNew"); await wait(500);
const quadros = async () => JSON.parse(await liveField()).layers[0].frames;
await page.locator('#liveKb [data-k="Q"]').click();
for (const cor of [0, 3, 5]) {                       // vermelho, verde, azul, um por quadro
  await page.locator("#edSwatches > *").nth(cor).click(); await wait(200);
  if (cor !== 5) { await page.click("#edNew"); await wait(300); }
}
let q = await quadros();
check(q.length === 3 && q.map((f) => f.keys.Q).join() === "#ff3b30,#34c759,#0a84ff", "3 quadros: " + q.map((f) => f.keys.Q));
const tempos = q.map((f) => f.t).join();
await page.locator("#edStrip").scrollIntoViewIfNeeded(); await wait(200);
const a = await page.locator("#edStrip button").nth(0).boundingBox(), c = await page.locator("#edStrip button").nth(2).boundingBox();
await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2); await page.mouse.down();
await page.mouse.move(c.x + c.width / 2, c.y + c.height / 2, { steps: 8 }); await page.mouse.up(); await wait(400);
q = await quadros();
check(q.map((f) => f.keys.Q).join() === "#34c759,#0a84ff,#ff3b30", "o vermelho foi para o fim: " + q.map((f) => f.keys.Q));
check(q.map((f) => f.t).join() === tempos, "os tempos ficaram nos mesmos lugares");
check((await text("edIdx")) === "Quadro 3/3", "o quadro movido segue selecionado: " + (await text("edIdx")));
await saveScreenshot(await page.screenshot(), "live-reordenar.png");
await page.click("#edUndo"); await wait(300);
check((await quadros()).map((f) => f.keys.Q).join() === "#ff3b30,#34c759,#0a84ff", "Desfazer devolve a ordem");
