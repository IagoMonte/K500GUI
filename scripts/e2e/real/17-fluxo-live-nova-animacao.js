// Botão "Nova" do Live mode: cria uma animação limpa, dá para pintar, salvar e reabrir pela galeria.
await fresh();
await liveTab();
await page.click("#liveNew"); await wait(500);
const m = JSON.parse(await liveField());
check(m.name === "Nova animação 1" && m.layers.length === 1 && m.layers[0].type === "frames", "animação em branco: " + JSON.stringify(m).slice(0, 120));
check(!(await text("liveStatus")).includes("inválido") && !(await text("liveStatus")).includes("erro"), "o motor aceitou: " + (await text("liveStatus")));
check((await list("LiveModeGallery")).every((f) => !f.includes("Nova")), "Nova não grava na galeria sozinha");
await saveScreenshot(await page.screenshot(), "live-nova.png");
// pinta uma tecla no quadro e salva
await page.locator(`#liveKb [data-k="Q"]`).click(); await wait(150);
await page.locator("#edSwatches > *").first().click(); await wait(300);
await page.click("#liveSave"); await wait(600);
check((await gallery()).includes("Nova animação 1"), "salvou na galeria: " + (await gallery()));
const salvo = JSON.parse((await readFile_("LiveModeGallery/Nova animação 1.k5live")) || "null");
check(salvo && Object.keys(salvo.layers[0].frames[0].keys).length === 1, "a tecla pintada foi para o arquivo: " + JSON.stringify(salvo?.layers?.[0]?.frames));
// a segunda nova ganha outro nome
await page.click("#liveNew"); await wait(500);
check(JSON.parse(await liveField()).name === "Nova animação 2", "nome não repete: " + JSON.parse(await liveField()).name);
