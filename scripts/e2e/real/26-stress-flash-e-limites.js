// Brilho/velocidade nos limites, todos os modos, e Aplicar martelado em volta do intervalo de 5 s da flash.
await fresh();
const teclar = async (id, k, n = 1) => { await page.focus("#" + id); for (let i = 0; i < n; i++) await page.keyboard.press(k); await wait(150); };
await teclar("bri", "ArrowRight", 10); await teclar("spd", "ArrowRight", 10);
check((await text("briV")) === "4/4" && (await text("spdV")) === "4/4", "não passa do máximo");
await teclar("bri", "ArrowLeft", 10); await teclar("spd", "ArrowLeft", 10);
check((await text("briV")) === "1/4" && (await text("spdV")) === "0/4", "não passa do mínimo");

const modos = await page.evaluate(() => [...document.querySelectorAll("#ledMode option")].map((o) => o.value));
check(modos.length === 22, "estático + 21 efeitos: " + modos.length);
const ruins = [];
for (const m of modos) {
  await page.selectOption("#ledMode", m); await wait(60);
  if (await dirty()) { await click("save", 120); if ((await toast()).includes("sem .hex") || (await toast()).startsWith("Não")) ruins.push(m + ": " + (await toast())); }
}
check(!ruins.length, "todo modo salva com .hex: " + ruins.join(" | "));

await page.selectOption("#ledMode", "static");
const cores = new Set();
for (let b = 1; b <= 4; b++) {
  await page.evaluate((v) => { const e = document.getElementById("bri"); e.value = v; e.dispatchEvent(new Event("input")); }, b);
  await click("save", 300);
  cores.add(await readFile_("Profiles/Perfil 1/RGB_COLOR.hex"));
}
check(cores.size === 4, "os 4 níveis de brilho geram arquivos diferentes: " + cores.size);

// flash: o primeiro vai, a rajada é recusada em voz alta e não escreve
await liveTab(); await click("liveSend", 1500);
check((await world()).playing, "live tocando antes do teste");
await openTab("Perfil 1");
await click("apply", 600);
check((await world()).writes.length === 3 && !(await world()).playing, "primeiro Aplicar grava e para o live");
await liveTab(); await click("liveSend", 1500); await openTab("Perfil 1");
for (let i = 0; i < 8; i++) await page.click("#apply");
await wait(500);
check((await world()).writes.length === 3, "rajada dentro dos 5 s não grava: " + (await world()).writes.length);
check((await toast()).includes("muito próxima"), "diz o motivo: " + (await toast()));
check((await world()).playing, "recusa por intervalo não derruba o live");
await ctl({ advance: 6 }); await click("apply", 600);
check((await world()).writes.length === 6, "passados 5 s grava: " + (await world()).writes.length);
// a borda: ~3 s depois da última gravação recusa, ~6 s depois aceita
await ctl({ advance: 3 }); await click("apply", 400);
check((await world()).writes.length === 6, "~3,5 s depois ainda recusa: " + (await world()).writes.length);
await ctl({ advance: 3 }); await click("apply", 600);
check((await world()).writes.length === 9, "~7 s depois grava: " + (await world()).writes.length);
// Aplicar e salvar cedo demais: salva e diz que não aplicou
await paint(5); await click("applySave", 700);
check((await toast()).startsWith("Salvo. Não aplicado") && !(await dirty()) && (await world()).writes.length === 9, "salva e avisa: " + (await toast()));
for (let i = 0; i < 5; i++) { await ctl({ advance: 5 }); await click("apply", 400); }
check((await world()).writes.length === 24, "cinco ciclos de 5 s gravam cinco vezes: " + (await world()).writes.length);
