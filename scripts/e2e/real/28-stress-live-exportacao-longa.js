// Animação legítima (preview fluido) cuja tradução de 18000 quadros passa do tempo limite de 60 s:
// a janela segue usável, a falha é dita em voz alta, nada vai ao teclado e dá para enviar de novo.
await fresh(); await liveTab();
await setLive(animation("lenta de exportar", "let s=0; for (let k=0;k<8e5;k++) s+=k&7; return [s%255, 80, 0];", { fps: 30, duration: 600 }));
await wait(800);
check((await litKeys()) > 40 && !(await text("liveErrors")), "o preview roda normalmente: " + (await text("liveErrors")));
const t0 = Date.now();
await page.click("#liveSend"); await wait(500);
check((await text("liveSend")) === "Preparando…" && (await page.isDisabled("#liveSend")), "mostra que está preparando");
await openTab("Jogos");
check((await activeTab()) === "Jogos", "a janela responde durante a exportação");
await page.click("#liveTab");
while (Date.now() - t0 < 75000 && (await text("liveSend")) === "Preparando…") await wait(1000);
console.log("exportação desistiu/terminou em (ms):", Date.now() - t0, "|", await text("liveSvc"));
check((await text("liveSend")) === "Enviar ao teclado", "o botão volta");
const enviados = (await world()).sends?.length || 0;
if (!enviados) check((await text("liveSvc")).includes("não terminou"), "falha com mensagem: " + (await text("liveSvc")));
await setLive(animation("leve", "return [0,255,0];"));
await click("liveSend", 1500);
check((await world()).sends?.length === enviados + 1, "o próximo envio funciona: " + (await text("liveSvc")));
