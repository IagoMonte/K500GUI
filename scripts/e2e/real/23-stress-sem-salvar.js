// "Só um perfil pode ter mudanças não salvas", forçada por todas as portas de entrada.
// o prompt() nativo trava o dev-browser: o cenário responde por window.prompt
const renomear = async (de, para) => { await page.evaluate((v) => { window.prompt = () => v; }, para); await tab(de).dblclick(); await wait(350); };
await fresh();
const sujos = async () => { const s = await session(); return s?.draft?.name ?? null; };

await paint(4);
// clicar em outro perfil: Cancelar, Esc e clique fora mantêm o rascunho
for (const sair of [() => answer("Cancelar"), () => page.keyboard.press("Escape"), () => page.mouse.click(5, 790)]) {
  await tab("Jogos").click(); await wait(300);
  check(!!(await modal()), "pergunta ao trocar de perfil");
  await sair(); await wait(300);
  check((await activeTab()) === "Perfil 1" && (await dirty()), "desistir mantém o rascunho aberto");
}
// + Perfil martelado
const mais = page.locator("#tabs .tab", { hasText: "+ Perfil" });
await mais.click(); await mais.click({ force: true, timeout: 1000 }).catch(() => {}); await wait(300);
if (await modal()) await answer("Cancelar");
await wait(300);
check((await modal()) === null && (await list("Profiles")).length === 3, "um só modal e nenhum perfil criado");
// duplo clique em outra aba com rascunho: não renomeia nem perde o rascunho
await tab("Trabalho").dblclick(); await wait(400);
if (await modal()) await answer("Cancelar");
check((await activeTab()) === "Perfil 1" && (await dirty()), "duplo clique em outra aba não perde o rascunho");
// pela aba Live mode: ir não pergunta; voltar ao mesmo perfil não pergunta; ir a outro pergunta
await liveTab();
check((await modal()) === null, "Live mode não pergunta");
await tab("Jogos").click(); await wait(400);
check(!!(await modal()), "da aba Live para outro perfil pergunta");
await answer("Cancelar");
await openTab("Perfil 1");
check((await modal()) === null && (await dirty()), "voltar ao próprio perfil não pergunta");
// renomear o perfil sujo: o rascunho vai junto, o salvo não muda
await renomear("Perfil 1", "Rascunho");
check((await dirty()) && (await saved("Rascunho")).led.color === "#ff3b30", "renomear não salva o rascunho");
await reopen();
check((await activeTab()) === "Rascunho" && (await dirty()) && (await sujos()) === "Rascunho", "o rascunho renomeado sobrevive");
// salvar que falha: continua no perfil sujo
await ctl({ fail: { SaveProfile: "disco cheio" } });
await tab("Jogos").click(); await wait(300); await answer("Salvar");
check((await activeTab()) === "Rascunho" && (await dirty()) && (await toast()).includes("disco cheio"), "falha ao salvar não troca de perfil: " + (await toast()));
await ctl({ fail: {} });
// excluir macro com rascunho aberto não vira um segundo perfil sujo
await page.locator("#macroDetail [data-act=del]").click(); await wait(600);
check((await dirty()) && (await sujos()) === "Rascunho", "excluir macro não muda quem está sujo: " + (await sujos()));
await tab("Jogos").click(); await wait(300); await answer("Descartar");
check((await activeTab()) === "Jogos" && !(await dirty()), "depois de descartar o Jogos abre limpo");
// apagar o perfil sujo leva o rascunho
await paint(1);
await page.locator("#tabs [data-del]").click(); await answer("Apagar");
check(!(await dirty()) && (await sujos()) === null, "apagar leva o rascunho");

// layout é global: não suja
await size("100%"); await size("60%");
check(!(await dirty()), "trocar layout não suja o perfil");
// desfazer à mão uma mudança volta a limpo: tirar a cor própria de uma tecla e pintar a mesma de volta
await fresh();
await openTab("Jogos");
await key("A").click(); await page.click("#clearColor"); await wait(200);
await paint(0); await page.keyboard.press("Escape"); await wait(200);
check(!(await dirty()), "perfil idêntico ao salvo (A volta a #ff3b30) não pode ficar 'não salvo'");
