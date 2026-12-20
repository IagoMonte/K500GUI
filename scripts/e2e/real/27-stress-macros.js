// Macros: criar e excluir muitas, com vínculos, rascunho aberto e reabertura.
await fresh();
// O teclado tem 8 slots: a 9ª macro é recusada com aviso, e o rodapé continua na janela com a lista cheia.
await fresh();
const rodape = () => page.evaluate(() => document.getElementById("apply").getBoundingClientRect().bottom <= innerHeight);
// criar abre o editor: cada macro ganha um passo e é salva (a vazia abandonada some por desenho)
const nova = async () => { await page.click("#newMacro"); await wait(40); if (await page.locator("#macroModal").isVisible()) { await page.click("#mmTap"); await page.click("#mmSave"); await wait(80); } };
for (let i = 0; i < 60; i++) await nova();
await wait(500);
const nomes = () => page.evaluate(() => [...document.querySelectorAll("#macroList li span")].map((s) => s.textContent));
check((await nomes()).length === 8 && (await session()).macros.length === 8, "8 macros na tela e na sessão (limite do teclado): " + (await nomes()).length);
check((await toast()).includes("só 8 macros"), "o limite é dito: " + (await toast()));
await saveScreenshot(await page.screenshot(), "stress-muitas-macros.png");
check(await rodape(), "o rodapé (Aplicar) continua na janela com a lista cheia");

// vínculos do Jogos apontam para as macros 0 e 1: excluir a 0 reindexa em disco
await openTab("Jogos"); await paint(4);   // rascunho aberto
await page.locator("#macroList li").first().click();
await page.locator("#macroDetail [data-act=del]").click(); await wait(500);
check(JSON.stringify((await saved("Jogos")).binds) === '{"Q":0}', "vínculos reindexados no disco: " + JSON.stringify((await saved("Jogos")).binds));
check((await dirty()) && (await saved("Jogos")).led.color === "#0a84ff", "o rascunho não foi salvo junto");
await reopen();
check((await activeTab()) === "Jogos" && (await dirty()) && !(await toast()).includes("não"), "reabre com o rascunho e sem avisos: " + (await toast()));
await click("apply", 600);
check((await toast()).includes("Aplicado") && (await world()).writes?.length === 4, "o perfil com macro grava 4 pacotes: " + (await toast()));
// nomes não podem se repetir (a lista só se distingue pelo nome)
await nova(); await wait(300);
const n = await nomes();
check(new Set(n).size === n.length, "criar depois de excluir não repete nome: " + n.filter((x, i) => n.indexOf(x) !== i));

// apagar todas: sobra vazio, sem vínculos, e volta assim
for (let i = 0; i < 70 && (await page.locator("#macroDetail [data-act=del]").count()); i++) { await page.click("#macroDetail [data-act=del]"); await wait(60); }
await wait(600);
check((await nomes()).length === 0 && (await text("macroDetail")) === "Nenhuma macro", "excluiu todas: " + (await nomes()).length);
check(JSON.stringify((await saved("Jogos")).binds) === "{}", "nenhum vínculo órfão em disco");
await reopen();
check((await nomes()).length === 0 && !(await toast()).includes("não"), "lista vazia sobrevive ao reabrir (não volta o exemplo): " + (await nomes()).length);
