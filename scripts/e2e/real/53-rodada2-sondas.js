// Sondas: galeria dos exemplos com prévia, desfazer/refazer entre animações, Aplicar cancelando envio.
await fresh();
await liveTab();
await wait(2500);
const semPrevia = await page.evaluate(() => [...document.querySelectorAll("#liveGallery [data-file]")].map((b) => b.title).filter((t) => t.includes("sem prévia")));
check(semPrevia.length === 0, "exemplos sem prévia: " + semPrevia.join(" | "));
await page.screenshot({ type: "png" }).then((b) => saveScreenshot(b, "r2-live.png"));

const a = animation("aaa", "return '#ff0000';"), b = animation("bbb", "return '#0000ff';");
await writeFile_("LiveModeGallery/aaa.k5live", a);
await writeFile_("LiveModeGallery/bbb.k5live", b);
await click("liveSave", 600);   // atualiza a galeria
await openTab("Jogos"); await liveTab();
await card("aaa"); await card("bbb");
for (const [btn, quer] of [["edUndo", "aaa"], ["edRedo", "bbb"], ["edUndo", "aaa"], ["edRedo", "bbb"]]) {
  await click(btn, 400);
  const s = await session();
  check(s.liveFile === quer && s.liveText === (quer === "aaa" ? a : b), `${btn}: sessão com arquivo ${s.liveFile}, esperava ${quer}`);
}

// Aplicar com envio em preparo e o teclado ainda no intervalo da flash
await openTab("Jogos");
await click("apply", 600);
await liveTab();
await setLive(animation("lenta", "if (i === 0) { const f = Date.now() + 15; while (Date.now() < f); } return '#fff';", { duration: 5 }));
await page.click("#liveSend"); await wait(200);
await openTab("Jogos");
await click("apply", 600);
const recusa = await toast();
check(recusa.includes("Não aplicado"), "esperava o Aplicar recusado (perfil com macro), veio: " + recusa);
await liveTab();
const envio = await text("liveSvc");
check(!envio.includes("você aplicou um perfil"), `o Aplicar falhou, mas o envio em preparo foi cancelado dizendo: "${envio}"`);
await openTab("Jogos");
await page.screenshot({ type: "png" }).then((b) => saveScreenshot(b, "r2-perfil.png"));
