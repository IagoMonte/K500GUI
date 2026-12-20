// Quem tem muitos perfis (um por jogo): a aba ativa, o + Perfil e o Live mode precisam continuar à mão.
// visual.md §1: Live mode "fixa à direita"; muitos perfis rolam na horizontal.
await fresh();
for (let i = 0; i < 15; i++) await newProfile();
check((await list("Profiles")).length === 18, "18 perfis no disco: " + (await list("Profiles")).length);
const naTela = (sel) => page.evaluate((s) => { const e = s === "ativa" ? [...document.querySelectorAll("#tabs .tab")].find((t) => t.className.includes("font-semibold")) : [...document.querySelectorAll("#tabs .tab")].find((t) => t.textContent === s); const r = e.getBoundingClientRect(); return r.left + r.width / 2 >= 0 && r.left + r.width / 2 <= innerWidth; }, sel);
check(await naTela("Live mode"), "a aba Live mode continua visível (fixa à direita) com 18 perfis");
check(await naTela("+ Perfil"), "o botão + Perfil continua ao alcance");

// roda do mouse sobre as abas (não há barra de rolagem)
const barra = await page.locator("#tabs").boundingBox();
await page.mouse.move(barra.x + 300, barra.y + barra.height / 2);
await page.mouse.wheel(0, 600); await wait(400);
const rolou = await page.evaluate(() => document.getElementById("tabs").scrollLeft);
const sobra = await page.evaluate(() => { const t = document.getElementById("tabs"); return t.scrollWidth - t.clientWidth; });
check(rolou >= sobra - 1, `a roda do mouse chega ao fim das abas (rolou ${rolou} de ${sobra} px)`);

// fecha no último perfil e reabre: o usuário precisa ver onde está
await reopen();
check((await activeTab()) === "Perfil 18", "reabre no último perfil: " + (await activeTab()));
check(await naTela("ativa"), "ao reabrir, a aba ativa está visível");
