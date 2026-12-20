// Teclado 100%: todas as teclas editáveis remapeadas e coloridas; troca de layout com remaps no caminho.
await fresh();
await size("100%");
const ids = await page.evaluate(() => [...document.querySelectorAll("#kb .key")].map((k) => [k.dataset.k, !!k.dataset.fixed]));
const editaveis = ids.filter(([, fixa]) => !fixa).map(([id]) => id);
console.log("100%:", ids.length, "teclas,", editaveis.length, "editáveis; sem célula:", ids.filter(([, f]) => f).map(([i]) => i).join(" "));

await click("actionsToggle");
const t0 = Date.now();
for (const [i, id] of editaveis.entries()) {
  await key(id).click();
  // mídia em todas: difere da natural de qualquer tecla
  await page.locator(`#actList button[data-act="${["media.volume-up", "media.volume-down", "media.play-pause", "media.next"][i % 4]}"]`).click();
  await key(id).click();   // desmarca
}
console.log("ms por remap (3 cliques):", Math.round((Date.now() - t0) / editaveis.length));
check((await page.locator("#kb .key[data-mod]").count()) === editaveis.length, "todas aparecem como modificadas: " + (await page.locator("#kb .key[data-mod]").count()));

// uma cor própria diferente em cada tecla, pelo seletor livre
await click("actionsToggle");
for (const [i, [id]] of ids.entries()) {
  await key(id).click();
  await page.evaluate((c) => { const p = document.querySelector("#swatches input[type=color]"); p.value = c; p.dispatchEvent(new Event("input")); p.dispatchEvent(new Event("change")); }, "#" + (0x101010 + i * 0x020305).toString(16).padStart(6, "0"));
  await key(id).click();
}
await click("save", 500);
let s = await saved("Perfil 1");
check(Object.keys(s.led.keys).length === ids.length, "salva uma cor por tecla: " + Object.keys(s.led.keys).length);
check(new Set(Object.values(s.led.keys)).size === ids.length, "cores todas diferentes");
check(Object.keys(s.keyMap).length === editaveis.length, "salva todos os remaps: " + Object.keys(s.keyMap).length);
check(!(await toast()).includes("sem .hex"), "gera os .hex: " + (await toast()));
await click("apply", 600);
check((await toast()).includes("Aplicado") && (await world()).writes.length === 3, "aplica o 100% cheio: " + (await toast()));
await reopen();
check((await page.locator("#kb .key[data-mod]").count()) === editaveis.length, "tudo volta ao reabrir");

// descer de layout com 100+ remaps: aplica e diz o que ficou de fora, sem apagar nada
for (const sz of ["70%", "65%", "60%"]) {
  await size(sz); await ctl({ advance: 6 });
  await click("apply", 600);
  const t = await toast();
  check(t.includes("Aplicado") && t.includes("Fora deste layout"), `aplica em ${sz} avisando o que ficou de fora: ${t.slice(0, 200)}`);
}
await saveScreenshot(await page.screenshot(), "stress-aplicar-60.png");
await size("100%");
check((await page.locator("#kb .key[data-mod]").count()) === editaveis.length && !(await dirty()), "voltar ao 100% mantém os remaps");
