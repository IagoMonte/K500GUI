// Com a janela baixa a página rola. Mexer em cor/brilho/tecla não pode jogar a rolagem de volta ao topo.
await fresh();
const y = () => page.evaluate(() => Math.round(window.scrollY));
for (const [w, h] of [[1024, 768], [1024, 560], [700, 600]]) {
  await page.setViewportSize({ width: w, height: h });
  await wait(300);
  if ((await page.evaluate(() => document.documentElement.scrollHeight - innerHeight)) < 60) { console.log(`${w}x${h}: sem rolagem`); continue; }
  await page.evaluate(() => scrollTo(0, 1e6));
  await wait(200);
  const antes = await y();
  await page.evaluate(() => { const b = document.getElementById("bri"); b.value = b.value === "2" ? "3" : "2"; b.dispatchEvent(new Event("input")); });
  await wait(250);
  const depois = await y();
  console.log(`${w}x${h}: rolagem ${antes} -> ${depois}`);
  check(Math.abs(depois - antes) < 5, `${w}x${h}: mudar o brilho rolou a página de ${antes} para ${depois}`);
}
// tamanho padrão da janela (main.go: 1024x768) com o painel de ações aberto
await page.setViewportSize({ width: 1024, height: 768 });
await click("actionsToggle");
const sobra = await page.evaluate(() => document.documentElement.scrollHeight - innerHeight);
await page.evaluate(() => scrollTo(0, 1e6));
await wait(200);
const a = await y();
await page.locator("#swatches .sw").nth(2).click();
await wait(250);
console.log(`1024x768 com ações (sobra ${sobra}px): rolagem ${a} -> ${await y()}`);
check(Math.abs((await y()) - a) < 5, "1024x768 com o painel de ações: escolher uma cor rolou a página");
await page.setViewportSize({ width: 1280, height: 800 });
