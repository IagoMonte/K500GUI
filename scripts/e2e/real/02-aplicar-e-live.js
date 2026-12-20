// Regressões de Aplicar, teclado e live (achados 8 a 13) com o teclado falso.

// (8) remap de um perfil não bloqueia o Aplicar de outro; tecla fora do layout é avisada
await fresh();
await size("100%"); await key("F1").click(); await page.keyboard.press("KeyA"); await page.keyboard.press("Escape"); await click("save");
await size("60%");
await click("apply", 800);
check((await world()).writes?.length === 3 && (await toast()).includes("F1"), "aplica e avisa o que ficou de fora: " + (await toast()));
await ctl({ advance: 6 });
await openTab("Trabalho"); await click("apply", 800);
check((await world()).writes.length === 6, "outro perfil aplica: " + (await toast()));

// (9) o Jogos de fábrica pode ser desvinculado e aplicado
await fresh();
await openTab("Jogos");
for (const nome of ["Copiar + Colar", "Combo Q-W-E"]) {
  await page.locator(".macro", { hasText: nome }).click(); await wait();
  await page.locator('#macroDetail [data-act="unbind"]').click(); await wait();
}
await click("apply", 800);
check((await world()).writes?.length === 3, "aplica depois de desvincular: " + (await toast()));

// (10) animação de teclado inteiro vai ao teclado em todos os formatos; fps fracionário também
for (const s of ["60%", "65%", "70%", "100%"]) {
  await fresh(); await size(s); await liveTab();
  await setLive(animation("branco", "return [255,255,255];", { fps: 29.97, duration: 1 }));
  await click("liveSend", 1500);
  const w = await world();
  check(w.sends?.length === 1 && w.sends[0].fps === 30 && w.sends[0].litFirst > 50, `${s}: enviou (${await text("liveSvc")})`);
}

// (11) pergunta da UI não atropela o modal de permissão: os dois são respondidos
await fresh();
await ctl({ usb: "permission" });
await paint(5);
await page.click("#apply"); await wait(700);
check((await modal())?.includes("Permissão"), "abre o modal de permissão");
for (let i = 0; i < 5; i++) await page.keyboard.press("Tab");
check((await modal())?.includes("Permissão"), "o modal continua lá");
await answer("Cancelar");
check((await toast()).includes("Não aplicado"), "o Go recebeu a resposta: " + (await toast()));

// (12) duplo clique em Aplicar grava uma vez só
await fresh();
await ctl({ usbMs: 200 });
await page.dblclick("#apply"); await wait(1500);
check((await world()).writes.length === 3 && !(await toast()).includes("próxima"), "uma gravação só: " + (await toast()));

// (13) soltar Super depois de trocar de janela não remapeia
await fresh();
await key("Q").click();
await page.keyboard.down("Meta");
await page.evaluate(() => window.dispatchEvent(new Event("blur")));
await page.keyboard.up("Meta"); await wait();
check((await keyText("Q")) === "Q" && !(await dirty()), "Q continua Q");
