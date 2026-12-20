// Jornada com macros e teclado problemático: macro vinculada grava as macros antes do KEY_MAP, excluir macro com
// rascunho, teclado desconectado, falha no meio, permissão (instalar e remover a regra) e o intervalo da flash.
const writes = async () => (await world()).writes?.length || 0;
const macros = () => page.evaluate(() => [...document.querySelectorAll("#macroList .macro span")].map((s) => s.textContent));

await fresh();
await openTab("Jogos");
await click("apply", 800);
// perfil com macro = 4 pacotes (macros, KEY_MAP, cor, efeito); o F5 não existe no 60% e fica de fora, dito no toast
check((await writes()) === 4 && (await toast()).includes("Aplicado") && (await toast()).includes("F5"), "macro vinculada grava 4 pacotes: " + (await toast()));
const w0 = await writes();
await ctl({ advance: 10 });

// cria uma macro, mexe no perfil e exclui "Copiar + Colar" com o rascunho aberto
await click("newMacro");   // criar abre o editor: dá um passo e salva, senão a macro vazia some ao fechar
await page.locator("#mmTap").click(); await page.locator("#mmSave").click(); await wait(400);
check((await macros()).length === 4, "macro nova");
await paint(3);
await page.locator(".macro", { hasText: "Copiar + Colar" }).click(); await wait();
await page.locator('#macroDetail [data-act="del"]').click(); await wait(600);
let j = await saved("Jogos");
check(j.binds.Q === 0 && j.binds.F5 === undefined, "vínculos reindexados no disco: " + JSON.stringify(j.binds));
check(j.led.color === "#0a84ff" && (await dirty()), "excluir a macro não salva o resto do rascunho");
await reopen();
check((await macros()).join("|") === "Combo Q-W-E|Enter duplo|Nova macro 4", "macros voltam: " + (await macros()));
check((await dirty()) && (await session()).draft?.binds.Q === 0, "rascunho com vínculo certo");

// desvincula, salva
await page.locator(".macro", { hasText: "Combo Q-W-E" }).click(); await wait();
await page.locator('#macroDetail [data-act="unbind"]').click(); await wait();
await click("save");
j = await saved("Jogos");
check(Object.keys(j.binds).length === 0 && j.led.color === "#34c759", "salvo sem vínculos");
check((await list("Profiles/Jogos")).includes("KEY_MAP.hex"), "agora gera .hex");

// teclado fora da tomada: avisa, não perde nada
await ctl({ usb: "nodevice" });
await paint(6); await click("apply", 1200);
check((await writes()) === w0 && (await toast()).includes("Não aplicado") && (await dirty()), "sem teclado: " + (await toast()));
// falha no meio
await ctl({ usb: "partial", advance: 10 });
await click("applySave", 1200);
check((await saved("Jogos")).led.color === "#bf5af2", "Aplicar e salvar salva mesmo se o envio falha");
check((await toast()).startsWith("Salvo.") && (await toast()).includes("Não aplicado"), "diz o que deu certo e o que não: " + (await toast()));

// voltou: aplica; logo em seguida de novo é recusado pelo intervalo
await ctl({ usb: "ok", advance: 10 });
const base = await writes();
await click("apply", 900);
check((await writes()) === base + 3, "aplica quando o teclado volta: " + (await toast()));
await click("apply", 900);
check((await writes()) === base + 3 && (await toast()).includes("Não aplicado"), "intervalo da flash avisado: " + (await toast()));

// sem permissão: instala a regra, aplica, e depois remove
await ctl({ usb: "permission", advance: 10 });
await click("apply", 800);
check((await modal())?.includes("Permissão"), "modal de permissão");
await answer("Instalar regra permanente"); await wait(900);
check((await writes()) === base + 6, "aplicou depois de instalar: " + (await toast()));
await reopen();
check(await page.locator("#removeRule").isVisible(), "reaberto mostra Remover regra");
await page.click("#removeRule"); await wait(600);
await answer("Remover regra"); await wait(600);
check(!(await page.locator("#removeRule").isVisible()), "o botão some após remover: " + (await toast()));
