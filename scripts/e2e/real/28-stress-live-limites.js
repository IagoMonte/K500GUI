// Live mode no limite: 18000 quadros exatos e um a mais, fps extremos, muitas camadas, fórmula pesada.
await fresh(); await size("100%"); await liveTab();
const svc = () => text("liveSvc");
const enviar = async (max = 60000) => {
  const antes = (await world()).sends?.length || 0, t0 = Date.now();
  await page.click("#liveSend");
  while (Date.now() - t0 < max) { await wait(100); if ((await text("liveSend")) === "Enviar ao teclado") break; }
  await wait(200);
  const s = (await world()).sends || [];
  return { ms: Date.now() - t0, novo: s.length > antes ? s[s.length - 1] : null };
};
const onda = "return hsv(t*90 + x*360);";

// passou do limite: falha em voz alta e nada é enviado
for (const [nome, extra] of [["um a mais", { fps: 30, duration: 600.02 }], ["240 fps", { fps: 240, duration: 75.01 }], ["gigante", { fps: 30, duration: 1e12 }], ["fps minúsculo", { fps: 0.001, duration: 1e9 }]]) {
  await setLive(animation(nome, onda, extra));
  const r = await enviar(5000);
  check(!r.novo && (await svc()).includes("limite de 18000"), `${nome}: ${await svc()}`);
}
// arquivo inválido: números fora da faixa
for (const [extra, campo] of [[{ fps: 241 }, "fps"], [{ fps: 0 }, "fps"], [{ duration: 0 }, "duration"], [{ duration: -1 }, "duration"], [{ fps: "30" }, "fps"]]) {
  await setLive(animation("x", onda, extra));
  check((await text("liveErrors")).includes(campo), `${JSON.stringify(extra)} recusado: ${await text("liveErrors")}`);
  const r = await enviar(3000);
  check(!r.novo && (await svc()).includes("Corrija"), "não envia arquivo inválido: " + (await svc()));
}
// extremos válidos
await setLive(animation("um quadro", onda, { fps: 1, duration: 0.001 }));
let r = await enviar(); check(r.novo?.frames === 1, "duration minúscula vira 1 quadro: " + JSON.stringify(r.novo) + " " + (await svc()));
await setLive(animation("fração", onda, { fps: 0.2, duration: 10 }));
r = await enviar(); check(r.novo?.fps === 1 && r.novo?.frames === 10, "fps 0,2 vira 1 fps: " + JSON.stringify(r.novo) + " " + (await svc()));

// no limite, com o 100% todo aceso
await setLive(animation("cheio", onda, { fps: 30, duration: 600 }));
r = await enviar();
console.log("envio de 18000 quadros no 100% (ms):", r.ms, JSON.stringify(r.novo));
check(r.novo?.frames === 18000, "envia exatamente 18000: " + (await svc()));
await wait(1600);
check((await svc()).includes("18000 quadros"), "estado mostra 18000: " + (await svc()));
await setLive(animation("cheio240", onda, { fps: 240, duration: 75 }));
r = await enviar(); check(r.novo?.frames === 18000 && r.novo?.fps === 240, "75 s a 240 fps: " + JSON.stringify(r.novo) + " " + (await svc()));

// muitas camadas
const camadas = (n) => JSON.stringify({ format: "k500gui-livemode", version: 1, name: n + " camadas", fps: 30, duration: 2,
  layers: Array.from({ length: n }, (_, i) => ({ type: "formula", blend: "add", opacity: 0.05, code: `return hsv(${i}*7 + t*90);` })) });
for (const n of [100, 1000]) {
  await setLive(camadas(n)); await wait(800);
  check((await text("liveStatus")).startsWith(n + " camada"), `${n} camadas: ${await text("liveStatus")} ${await text("liveErrors")}`);
  r = await enviar(40000);
  console.log(`envio com ${n} camadas, 60 quadros (ms):`, r.ms, r.novo ? "ok" : await svc());
  check(!!r.novo, `${n} camadas chegam ao teclado: ${await svc()}`);
}
// fórmula pesada que termina: ou desenha ou diz por que não, e a janela segue viva
await setLive(animation("pesada", "let s=0; for (let k=0;k<3e7;k++) s+=k; return [s%255,0,0];"));
await wait(2500);
console.log("fórmula pesada:", await text("liveErrors"));
check((await text("liveErrors")).includes("não terminou"), "fórmula lenta demais é avisada: " + (await text("liveErrors")));
await setLive(animation("leve", "return [0,255,0];")); await wait(800);
check((await litKeys()) > 90, "o preview volta com a fórmula leve: " + (await litKeys()));
// nome gigante não estoura a janela
await setLive(animation("N".repeat(500), onda)); await wait(500);
const sobra = await page.evaluate(() => { const v = document.getElementById("liveView"); return { v: v.scrollWidth - v.clientWidth, doc: document.documentElement.scrollWidth - innerWidth, campo: Math.round(document.getElementById("liveText").getBoundingClientRect().right), win: innerWidth }; });
await saveScreenshot(await page.screenshot(), "stress-live-nome-gigante.png");
check(sobra.doc <= 0 && sobra.campo <= sobra.win, "nome de 500 letras não empurra o painel do arquivo para fora: " + JSON.stringify(sobra));
