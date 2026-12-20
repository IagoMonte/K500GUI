// Gradiente em movimento (Deslizar/Girar): gera os quadros do loop no arquivo, as teclas fora da seleção ficam fixas e Desfazer volta.
await fresh();
await liveTab();
await page.click("#liveNew"); await wait(500);
const quadros = async () => JSON.parse(await liveField()).layers[0].frames;
await openCard("edGrad");
await page.locator("#edGradMotion").scrollIntoViewIfNeeded(); await wait(200);
await page.selectOption("#edGradMotion", "slide"); await wait(900);   // quadro em branco: gera sem perguntar
let q = await quadros();
check(q.length >= 8 && q.length <= 60, "quadros do loop gerados: " + q.length);
check(q.every((f, i) => i === 0 || f.t > q[i - 1].t), "tempos crescentes");
check(JSON.stringify(q[0].keys) !== JSON.stringify(q[Math.floor(q.length / 2)].keys), "o gradiente anda entre os quadros");
check(Object.keys(q[0].keys).length > 55, "pintou o teclado todo (sem seleção): " + Object.keys(q[0].keys).length);
await saveScreenshot(await page.screenshot(), "live-gradiente-movimento.png");
// gira, com 2 ciclos
await page.selectOption("#edGradMotion", "rotate"); await wait(700);
await page.fill("#edGradCycles", "2"); await page.press("#edGradCycles", "Tab"); await wait(700);
const r = await quadros();
check(JSON.stringify(r) !== JSON.stringify(q) && r.length === q.length, "girar com 2 ciclos regenerou os quadros");
// sem pergunta enquanto os quadros são os gerados; Desfazer volta passo a passo até o quadro em branco
for (let i = 0; i < 6 && (await quadros()).length > 1; i++) { await page.click("#edUndo"); await wait(200); }   // para no quadro em branco: o próximo Desfazer voltaria à animação anterior
const fim = await quadros();
check(fim.length === 1 && Object.keys(fim[0].keys).length === 0, "Desfazer devolve o quadro em branco: " + fim.length);
