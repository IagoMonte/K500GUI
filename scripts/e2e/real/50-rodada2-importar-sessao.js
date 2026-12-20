// Importar um .k5live desliga o vínculo com a animação que estava aberta. Esse "desligado" precisa
// chegar à sessão: senão, ao reabrir o app, Salvar grava por cima da animação antiga sem perguntar.
await fresh();
const original = animation("minha", "return '#ff0000';");
await writeFile_("LiveModeGallery/minha.k5live", original);
await liveTab();
await card("minha");
const importado = animation("minha", "return '#0000ff';");   // outro arquivo, mesmo "name"
await page.evaluate((t) => {
  const dt = new DataTransfer();
  dt.items.add(new File([t], "baixado.k5live"));
  const i = document.getElementById("liveFile");
  i.files = dt.files;
  i.dispatchEvent(new Event("change"));
}, importado);
await wait(600);
check((await liveField()) === importado, "o importado não entrou no campo");
const s = await session();
check(s?.liveFile === "", `sessão ainda liga o texto importado ao arquivo "${s?.liveFile}"`);
await reopen();
await liveTab();
await click("liveSave", 700);
const depois = await readFile_("LiveModeGallery/minha.k5live");
check((await modal()) !== null || depois === original, "Salvar depois de reabrir sobrescreveu 'minha' com o importado, sem perguntar");
