// Transição entre dois quadros com o mouse de verdade: dois quadros (tudo vermelho, tudo azul) e o gradiente varrendo o meio.
await fresh();
await liveTab();
await page.click("#liveNew"); await wait(500);
const quadros = async () => JSON.parse(await liveField()).layers[0].frames;
await page.locator("#edSwatches > *").nth(0).click();                       // vermelho
await page.click("#edFill"); await wait(250);                               // quadro 1: todas as teclas vermelhas
await page.click("#edNew"); await wait(300);
await page.locator("#edSwatches > *").nth(5).click();                       // azul
await page.click("#edFill"); await wait(250);                               // quadro 2: todas azuis
let q = await quadros();
check(q.length === 2 && q[0].keys.Q === "#ff3b30" && q[1].keys.Q === "#0a84ff", "dois quadros, vermelho e azul");
await page.locator("#edStrip").scrollIntoViewIfNeeded(); await wait(200);
await page.locator("#edStrip button").nth(0).click();
await page.locator("#edStrip button").nth(1).click({ modifiers: ["Shift"] }); await wait(150);
await openCard("edFrameTools");
await page.selectOption("#edTransType", "wipe"); await wait(100);
check(await page.locator("#edTransAngle").isVisible(), "o gradiente mostra a direção");
await page.fill("#edTransAngle", "0"); await page.fill("#edTransN", "4");
await page.click("#edTransition"); await wait(500);
q = await quadros();
check(q.length === 6, "4 quadros de transição entre os dois: " + q.length);
const meio = q[3].keys;                                                      // varredura já passou pelo meio do teclado
const azul = (hex) => parseInt(hex.slice(5, 7), 16);
check(azul(meio["1"]) > azul(meio["Backspace"]), "a esquerda já virou e a direita ainda não: " + meio["1"] + " / " + meio["Backspace"]);
check(q[0].keys.Q === "#ff3b30" && q.at(-1).keys.Q === "#0a84ff", "os quadros das pontas não mudaram");
await saveScreenshot(await page.screenshot(), "live-transicao.png");
// tipo "Corte": no meio salta; desfaz e troca para brilho
await page.click("#edUndo"); await wait(300);
check((await quadros()).length === 2, "Desfazer devolve os dois");
await page.locator("#edStrip button").nth(0).click();
await page.locator("#edStrip button").nth(1).click({ modifiers: ["Shift"] }); await wait(150);
await page.selectOption("#edTransType", "fade"); await page.fill("#edTransN", "3");
await page.click("#edTransition"); await wait(400);
q = await quadros();
check(q.length === 5 && q[2].keys.Q === "#000000", "brilho: o quadro do meio é preto: " + q[2]?.keys.Q);
