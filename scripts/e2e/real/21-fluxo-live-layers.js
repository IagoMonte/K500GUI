// Layers do editor com mouse de verdade: pilha, seleção que cada layer lembra, olho, solo, opacidade e reordenar.
await fresh();
await liveTab();
await page.click("#liveNew"); await wait(500);
const modo = async () => JSON.parse(await liveField());
const nomes = () => page.evaluate(() => [...document.querySelectorAll("#edLayerList [data-name]")].map((n) => n.textContent));
const selecionadas = () => page.evaluate(() => [...document.querySelectorAll("#liveKb [data-k].outline-2")].map((k) => k.dataset.k).sort());
const linha = (n) => page.locator("#edLayerList [role=listitem]", { hasText: n });
await page.locator("#edLayers").scrollIntoViewIfNeeded(); await wait(200);
check((await nomes()).join() === "quadros", "começa com uma layer: " + (await nomes()));
// layer 1: pinta a Q de vermelho
await page.locator('#liveKb [data-k="Q"]').click(); await page.locator("#edSwatches > *").nth(0).click(); await wait(300);
// layer nova no topo: seleção própria, pinta a W de verde
await page.click("#edLayerNew"); await wait(400);
check((await nomes()).join() === "Layer 2,quadros", "layer nova no topo: " + (await nomes()));
check((await selecionadas()).length === 0, "a layer nova começa sem seleção: " + (await selecionadas()));
await page.locator('#liveKb [data-k="W"]').click(); await page.locator("#edSwatches > *").nth(3).click(); await wait(300);
// volta para a layer 1: a Q continua selecionada, a W não
await linha("quadros").click(); await wait(300);
check((await selecionadas()).join() === "Q", "a layer 1 lembra a sua seleção (Q): " + (await selecionadas()));
await linha("Layer 2").click(); await wait(300);
check((await selecionadas()).join() === "W", "a layer 2 lembra a sua (W): " + (await selecionadas()));
let m = await modo();
check(m.layers[0].frames[0].keys.Q && !m.layers[0].frames[0].keys.W && m.layers[1].frames[0].keys.W && !m.layers[1].frames[0].keys.Q, "cada cor foi para a sua layer");
// opacidade da layer 2 e olho
await page.click('[data-insp="layer"]'); await wait(150);
check((await text("edPropTitle")) === "Layer 2", "o inspetor mostra a layer escolhida: " + (await text("edPropTitle")));
await page.locator("#edPropOpacity").fill("50"); await wait(300);
await page.click('[data-insp="edit"]'); await wait(150);
check(Math.abs((await modo()).layers[1].opacity - 0.5) < 0.01, "opacidade 50% no arquivo");
await linha("Layer 2").locator("[data-eye]").click(); await wait(300);
check((await modo()).layers[1].hidden === true, "olho oculta a layer");
await linha("Layer 2").locator("[data-eye]").click(); await wait(300);
// solo na layer 1
await linha("quadros").locator("[data-solo]").click(); await wait(300);
check((await text("edLayerSolo")).includes("solo"), "aviso de solo: " + (await text("edLayerSolo")));
check(!JSON.stringify(await modo()).includes("solo"), "o solo não vai para o arquivo");
await saveScreenshot(await page.screenshot(), "live-layers.png");
await linha("quadros").locator("[data-solo]").click(); await wait(200);
// reordena arrastando o ⠿ da layer 1 para cima da 2
const g = await linha("quadros").locator("[data-grip]").boundingBox(), alvo = await linha("Layer 2").boundingBox();
await page.mouse.move(g.x + g.width / 2, g.y + g.height / 2); await page.mouse.down();
await page.mouse.move(alvo.x + 20, alvo.y + 4, { steps: 6 }); await page.mouse.up(); await wait(400);
check((await nomes()).join() === "quadros,Layer 2", "reordenou pela lista: " + (await nomes()));
check((await modo()).layers.map((l) => l.name).join() === "Layer 2,quadros", "e no arquivo");
check((await selecionadas()).join() === "Q", "a layer movida continua em edição com a seleção dela: " + (await selecionadas()));
// desfazer volta a ordem
await page.click("#edUndo"); await wait(300);
check((await nomes()).join() === "Layer 2,quadros", "Desfazer devolve a ordem");
