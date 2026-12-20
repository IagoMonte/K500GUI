// Muitos perfis e nomes longos: as regras da barra de abas (visual.md §1 e §4) continuam valendo.
// o prompt() nativo trava o dev-browser: o cenário responde por window.prompt
const renomear = async (de, para) => { await page.evaluate((v) => { window.prompt = () => v; }, para); await tab(de).dblclick(); await wait(350); };
await fresh();
for (let i = 0; i < 20; i++) await newProfile();
check((await tabs()).length === 3 + 20 + 2, "23 perfis + '+ Perfil' + Live mode: " + (await tabs()).length);
check((await list("Profiles")).length === 23, "uma pasta por perfil");

const naTela = (sel) => page.evaluate((s) => { const e = document.querySelector(s); if (!e) return null; const r = e.getBoundingClientRect(); return { l: Math.round(r.left), r: Math.round(r.right), ok: r.left >= 0 && r.right <= innerWidth }; }, sel);
// visual.md §4: a aba Live mode é "fixa à direita da barra de abas"
const lv = await naTela("#liveTab");
await saveScreenshot(await page.screenshot(), "stress-muitos-perfis.png");
check(lv.ok, "com 23 perfis a aba Live mode continua visível à direita (visual.md §1/§4): " + JSON.stringify(lv));
// o perfil recém-criado está aberto: a aba dele (e o × de apagar) precisa aparecer
const del = await naTela("#tabs [data-del]");
check(del.ok, "o × do perfil recém-criado está visível: " + JSON.stringify(del));

// rolagem sem barra (visual.md §1): a roda comum do mouse sobre as abas
await page.evaluate(() => { document.getElementById("tabs").scrollLeft = 0; });
await page.mouse.move(600, 25); await page.mouse.wheel(0, 600); await wait(300);
const rolou = await page.evaluate(() => document.getElementById("tabs").scrollLeft);
console.log("scrollLeft depois da roda vertical:", rolou);

check((await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)), "a janela não ganha rolagem horizontal");
await reopen();
check((await tabs()).length === 25, "tudo volta ao reabrir");

// um nome longo sozinho
await fresh();
await openTab("Trabalho");
await renomear("Trabalho", "Perfil de edição de vídeo com atalhos do programa de montagem e cores para cada ferramenta da linha do tempo, versão final revisada");
const lv2 = await naTela("#liveTab"), del2 = await naTela("#tabs [data-del]");
await saveScreenshot(await page.screenshot(), "stress-nome-longo.png");
check(lv2.ok, "um nome longo não empurra a aba Live mode para fora: " + JSON.stringify(lv2));
check(del2.ok, "o × do nome longo continua visível: " + JSON.stringify(del2));

// nome longo sem espaços no modal de apagar: o texto não vaza do cartão
await renomear((await tabs())[2], "Z".repeat(150));
await page.evaluate(() => document.querySelector("#tabs [data-del]").click()); await wait(300);
const vaza = await page.evaluate(() => { const h = document.getElementById("permTitle"), c = h.parentElement; return c.scrollWidth - c.clientWidth; });
await saveScreenshot(await page.screenshot(), "stress-modal-nome-longo.png");
check(vaza <= 0, "título do modal não vaza do cartão (px a mais): " + vaza);
await answer("Cancelar");
