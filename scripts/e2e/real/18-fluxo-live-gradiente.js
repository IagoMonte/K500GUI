// Gradiente do editor de quadros com mouse de verdade: clicar na barra adiciona parada, arrastar move, o ângulo muda as teclas
// ao vivo, e tudo isso vai para o arquivo e é desfeito de uma vez.
await fresh();
await liveTab();
await page.click("#liveNew"); await wait(500);
const keysDoQuadro = async () => JSON.parse(await liveField()).layers[0].frames[0].keys;
await openCard("edGrad");
await page.locator("#edGradStrip").scrollIntoViewIfNeeded(); await wait(200);
const barra = await page.locator("#edGradStrip").boundingBox();
// clique no meio da barra: parada nova
await page.mouse.click(barra.x + barra.width * 0.5, barra.y + barra.height / 2); await wait(400);
check((await page.locator("#edGradStops button").count()) === 3, "3 paradas depois do clique na barra");
const k1 = await keysDoQuadro();
check(Object.keys(k1).length > 40, "aplicou ao vivo em todas as teclas: " + Object.keys(k1).length);
// arrasta a parada nova para a direita com o mouse
const h = await page.locator("#edGradStops button").nth(1).boundingBox();
await page.mouse.move(h.x + h.width / 2, h.y + h.height / 2); await page.mouse.down();
await page.mouse.move(barra.x + barra.width * 0.8, h.y + h.height / 2, { steps: 6 }); await page.mouse.up(); await wait(400);
const k2 = await keysDoQuadro();
check(JSON.stringify(k2) !== JSON.stringify(k1), "arrastar a parada mudou as cores");
// ângulo 90: de cima para baixo
await page.fill("#edGradAngleN", "90"); await page.press("#edGradAngleN", "Tab"); await wait(400);
const k3 = await keysDoQuadro();
check(k3["1"] !== k3.Space, "90° separa a linha de cima da de baixo: " + k3["1"] + " / " + k3.Space);
await saveScreenshot(await page.screenshot(), "live-gradiente.png");
// Desfazer volta ao estado anterior (a mudança de ângulo é uma edição só)
await page.click("#edUndo"); await wait(300);
check(JSON.stringify(await keysDoQuadro()) !== JSON.stringify(k3), "Desfazer reverte o ângulo");
