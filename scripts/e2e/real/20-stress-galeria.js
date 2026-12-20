// Galeria cheia e nomes difíceis: todas aparecem, nada é sobrescrito sem aviso.
await fresh();
const N = 400;
await page.evaluate(async ([N, base]) => {
  for (let i = 0; i < N; i++) await fetch("/__fs?p=" + encodeURIComponent(`LiveModeGallery/anim ${String(i).padStart(3, "0")}.k5live`), { method: "PUT", body: base.replace("NOME", "anim " + String(i).padStart(3, "0")) });
}, [N, animation("NOME", "return hsv(x*360 + t*90);")]);
let t0 = Date.now();
await page.click("#liveTab");
await page.waitForFunction((n) => document.querySelectorAll("#liveGallery [data-file]").length >= n, N, { timeout: 20000 });
console.log(`galeria com ${N}: cartões em`, Date.now() - t0, "ms");
const total = (await gallery()).length;
await page.waitForFunction(() => { const c = document.querySelector("#liveGallery [data-file]:last-child canvas"); const d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data; for (let i = 0; i < d.length; i += 4) if (Math.max(d[i], d[i + 1], d[i + 2]) - Math.min(d[i], d[i + 1], d[i + 2]) > 100) return true; return false; }, null, { timeout: 25000 });
console.log("última miniatura desenhada em", Date.now() - t0, "ms");
await saveScreenshot(await page.screenshot(), "stress-galeria.png");
check(total >= N + 1, "todas na grade: " + total);
t0 = Date.now(); await page.locator('#liveGallery [data-file="anim 399"]').click(); await page.waitForFunction(() => document.getElementById("liveText").value.includes("anim 399"), null, { timeout: 10000 });
console.log("abrir um cartão (ms):", Date.now() - t0);

// nomes difíceis ao salvar
const salvar = async (nome, cor = "[1,2,3]") => { await setLive(animation(nome, `return ${cor};`)); await click("liveSave", 900); return toast(); };
const arquivos = () => list("LiveModeGallery");
for (const nome of ["火のアニメーション", "𝐀".repeat(90), "x".repeat(400), "../../fora"]) {
  const t = await salvar(nome);
  check(t.startsWith("Salva:"), `salva ${nome.slice(0, 20)}: ${t}`);
}
check((await list("Profiles")).length === 3 && !(await list("")).includes("fora.k5live"), "nada saiu da galeria");
// sósias caem no mesmo arquivo: pede confirmação antes de substituir
await salvar("Fogo", "[255,0,0]");
for (const sosia of ["fogo", "FOGO", "Fogo!", "🔥Fogo🔥"]) {
  await salvar(sosia, "[0,0,255]");
  const m = await modal();
  check(m?.includes("Substituir"), `sósia ${sosia} pergunta antes de substituir: ${m}`);
  if (m) await answer("Cancelar");
}
check((await readFile_("LiveModeGallery/Fogo.k5live")).includes("[255,0,0]"), "o Fogo original ficou intacto");
// nome só de emoji: recusa dizendo o motivo de verdade (o campo "name" existe)
const t = await salvar("🔥🔥🔥");
check(!t.startsWith("Salva"), "emoji puro não vira arquivo vazio");
console.log("nome só com emoji:", t);
check(!t.includes('dê um nome'), "a mensagem não pode mandar 'dê um nome' a quem já deu um: " + t);
// 4 sósias não criaram arquivos extras
const fogos = (await arquivos()).filter((f) => /^fogo/i.test(f));
check(fogos.length === 1, "um arquivo só para o Fogo: " + fogos);
