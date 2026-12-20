// Muitos quadros no editor: cada ação precisa continuar respondendo.
await fresh(); await liveTab();
const modo = (n) => JSON.stringify({ format: "k500gui-livemode", version: 1, name: "quadros" + n, fps: 30, duration: n / 30 + 1,
  layers: [{ type: "frames", frames: Array.from({ length: n }, (_, i) => ({ t: i / 30, keys: { Q: "#ff0000", W: i % 2 ? "#00ff00" : "#0000ff" } })) }] });
// tempo (ms) que a thread da tela fica presa numa ação
const preso = (js) => page.evaluate((js) => { const t0 = performance.now(); new Function(js)(); document.body.offsetHeight; return Math.round(performance.now() - t0); }, js);
const medidas = {};
for (const n of [300, 2000, 6000, 18000]) {
  const t0 = Date.now();
  await page.evaluate((t) => { const e = document.getElementById("liveText"); e.value = t; e.dispatchEvent(new Event("input")); }, modo(n));
  await page.waitForFunction((n) => document.querySelectorAll("#edStrip [data-frame]").length === n, n, { timeout: 25000 });
  const abrir = Date.now() - t0;
  const proximo = await preso("document.getElementById('edNext').click()");
  await page.click("#edSelNone"); await page.click("#liveKb [data-k=Q]"); await wait(100);
  if ((await text("edTarget")) !== "Q") check(false, "seleção da Q para medir a pintura: " + (await text("edTarget")));
  const pintar = await preso("document.querySelectorAll('#edSwatches button')[3].click()");
  medidas[n] = { abrir, proximo, pintar };
  console.log(n, "quadros:", JSON.stringify(medidas[n]), "(ms)");
}
// referência: um clique deve responder em bem menos de 1 s
check(medidas[300].pintar < 1000, "300 quadros: pintar em menos de 1 s: " + medidas[300].pintar);
check(medidas[2000].proximo < 1000, "2000 quadros: ◀ ▶ em menos de 1 s: " + medidas[2000].proximo);
check(medidas[2000].pintar < 1000, "2000 quadros: pintar uma tecla em menos de 1 s: " + medidas[2000].pintar);
check((await session()).liveText.includes("quadros18000"), "o texto grande está na sessão");
// trocar de aba e voltar com o arquivo grande
let t0 = Date.now(); await openTab("Jogos"); console.log("sair do live com 18000 quadros (ms):", Date.now() - t0);
t0 = Date.now(); await page.click("#liveTab"); await page.waitForFunction(() => document.getElementById("liveView").style.display === "flex"); await wait(100);
console.log("voltar ao live com 18000 quadros (ms):", Date.now() - t0);
await reopen(); await liveTab();
check((await liveField()).includes("quadros18000"), "18000 quadros sobrevivem ao reabrir");
