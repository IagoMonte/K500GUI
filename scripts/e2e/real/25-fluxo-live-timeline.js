// Timeline com mouse de verdade: trilhas alinhadas, agulha na régua, losangos que arrastam o tempo do quadro, zoom.
await fresh();
await liveTab();
await page.click("#liveNew"); await wait(500);
const quadros = async () => JSON.parse(await liveField()).layers[0].frames;
await page.locator('#liveKb [data-k="Q"]').click(); await page.locator("#edSwatches > *").nth(0).click(); await wait(200);
for (const cor of [3, 5]) { await page.click("#edNew"); await wait(250); await page.locator("#edSwatches > *").nth(cor).click(); await wait(200); }
let q = await quadros();
check(q.length === 3, "3 quadros: " + q.length);
check((await page.locator("#tlLanes [data-frame]").count()) === 3, "3 losangos na trilha");
await saveScreenshot(await page.screenshot(), "live-timeline.png");
// clica na régua: a agulha vai e o relógio acompanha
const reg = await page.locator("#tlRuler").boundingBox();
await page.mouse.click(reg.x + 150, reg.y + 14); await wait(300);
const ag = await page.locator("#tlPlayhead").boundingBox();
check(Math.abs(ag.x - (reg.x + 150)) < 3, "a agulha foi para onde clicou: " + ag.x + " vs " + (reg.x + 150));
// arrasta o 2º losango para a direita: o tempo do quadro muda
const d2 = await page.locator("#tlLanes [data-frame]").nth(1).boundingBox();
const antes = (await quadros())[1].t;
await page.mouse.move(d2.x + d2.width / 2, d2.y + d2.height / 2); await page.mouse.down();
await page.mouse.move(d2.x + d2.width / 2 + 60, d2.y + d2.height / 2, { steps: 6 }); await page.mouse.up(); await wait(400);
const depois = (await quadros())[1].t;
check(depois > antes + 0.1, "arrastar o losango mudou o tempo do quadro: " + antes + " -> " + depois);
await page.click("#edUndo"); await wait(300);
check((await quadros())[1].t === antes, "Desfazer volta ao tempo de antes (um arrasto = uma edição)");
// zoom: Ajustar e aproximar mudam a escala
const px0 = await text("tlZoomV");
await page.click("#tlZoomIn"); await wait(200);
check((await text("tlZoomV")) !== px0, "zoom mudou: " + px0 + " -> " + (await text("tlZoomV")));
