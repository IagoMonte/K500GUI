// O usuário seleciona várias teclas e remapeia apertando o teclado, depois de mexer em outros controles.
// visual.md §4 › Seleção de teclas e › KeyMap.
const selecionadas = () => page.evaluate(() => [...document.querySelectorAll("#kb .key.sel")].map((k) => k.dataset.k).sort().join(","));
const solta = async () => { await page.keyboard.press("Escape"); await wait(); };

// Ctrl+clique e Shift+clique somam à seleção (é o jeito de pintar teclas separadas de uma vez)
await fresh();
await key("A").click(); await wait();
await key("S").click({ modifiers: ["Control"] }); await wait();
check((await selecionadas()) === "A,S", `Ctrl+clique soma à seleção (esperado A,S; ficou "${await selecionadas()}")`);
await solta();
await key("A").click(); await wait();
await key("S").click({ modifiers: ["Shift"] }); await wait();
check((await selecionadas()) === "A,S", `Shift+clique soma à seleção (esperado A,S; ficou "${await selecionadas()}")`);

// buscar uma ação no painel e depois clicar numa tecla e apertar outra
await fresh();
await click("actionsToggle");
await page.click("#actQ"); await page.keyboard.type("vol"); await wait();
await key("W").click(); await wait();
await page.keyboard.press("KeyE"); await wait();
check((await keyText("W")) === "E", `depois de usar a busca, W+E remapeia (W ficou "${await keyText("W")}", a busca ficou "${await page.inputValue("#actQ")}")`);

// mexer no brilho e depois remapear
await fresh();
await page.click("#bri"); await wait();
await key("W").click(); await wait();
await page.keyboard.press("KeyE"); await wait();
check((await keyText("W")) === "E", `depois do slider de brilho, W+E remapeia (W ficou "${await keyText("W")}")`);

// escolher o modo de LED e depois remapear: a tecla apertada não pode ir para o seletor de modo
await fresh();
await page.focus("#ledMode");
await page.selectOption("#ledMode", "static"); await wait();
await key("W").click(); await wait();
await page.keyboard.press("KeyR"); await wait();
check((await page.inputValue("#ledMode")) === "static", `apertar R com W selecionada não troca o modo de LED (virou "${await page.inputValue("#ledMode")}")`);
check((await keyText("W")) === "R", `depois do seletor de modo, W+R remapeia (W ficou "${await keyText("W")}")`);

// Live mode: Ctrl+Z logo depois de ajustar o brilho da cor (o foco fica no slider)
await fresh(); await liveTab();
const original = await liveField();
await page.locator('#liveKb [data-k="Q"]').click(); await wait();
await page.locator('#edSwatches [data-c="#34c759"]').click(); await wait(1000);
await page.click("#edBri"); await wait(1000);
await page.keyboard.press("Control+z"); await wait(400);
await page.keyboard.press("Control+z"); await wait(400);
check((await liveField()) === original, "Ctrl+Z desfaz a pintura mesmo com o foco no slider de brilho");
// controle: tirando o foco do slider o mesmo atalho funciona (o problema é só o foco)
await page.evaluate(() => document.activeElement.blur());
await page.keyboard.press("Control+z"); await wait(400);
await page.keyboard.press("Control+z"); await wait(400);
check((await liveField()) === original, "controle: sem foco no slider o Ctrl+Z desfaz");

// Live mode: depois de digitar no arquivo, clicar numa tecla e apertar Esc limpa a seleção
await fresh(); await liveTab();
await page.click("#liveText"); await wait();
await page.locator('#liveKb [data-k="Q"]').click(); await wait();
await page.keyboard.press("Escape"); await wait();
check((await text("edTarget")) === "nenhuma tecla selecionada", `Esc limpa a seleção do live (ficou "${await text("edTarget")}")`);
const antes = await liveField();
await page.locator('#liveKb [data-k="W"]').click(); await wait();
await page.keyboard.press("KeyX"); await wait();
check((await liveField()) === antes, "tecla apertada com uma tecla do preview selecionada não é digitada dentro do arquivo");
