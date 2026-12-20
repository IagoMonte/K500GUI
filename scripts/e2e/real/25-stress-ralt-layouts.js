// Remap feito no 60% numa tecla que existe mas não tem célula nos outros layouts (RAlt):
// o Aplicar e o .hex dos outros layouts não podem ficar bloqueados (visual.md: tecla sem célula não é editável).
await fresh();
await key("RAlt").click(); await page.keyboard.press("KeyA"); await page.keyboard.press("Escape"); await wait();
await click("save", 500);
check(!(await toast()).includes("sem .hex"), "no 60% salva com .hex: " + (await toast()));
for (const sz of ["65%", "70%", "100%"]) {
  await size(sz); await ctl({ advance: 6 });
  await click("apply", 600);
  check((await toast()).includes("Aplicado"), `Aplicar em ${sz} com RAlt remapeada no 60%: ${await toast()}`);
}
// salvar uma mudança qualquer no 65% não pode deixar o perfil sem .hex
await size("65%"); await paint(1); await click("save", 500);
check(!(await toast()).includes("sem .hex"), "salvar no 65% gera .hex: " + (await toast()));
// e a pessoa não tem como desfazer ali: a tecla está desativada
await key("RAlt").click(); await wait();
console.log("popover da RAlt no 65%:", await page.evaluate(() => document.getElementById("bindSel").textContent.trim()));
await saveScreenshot(await page.screenshot(), "stress-ralt-65.png");
