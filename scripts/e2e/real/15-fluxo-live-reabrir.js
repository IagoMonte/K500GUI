// Voltar no dia seguinte e continuar uma animação; e o que a aba Live mode mostra depois de um erro ou troca de layout.
const sw = async (cor) => { await page.locator(`#edSwatches [data-c="${cor}"]`).click(); await wait(300); };

// abre um exemplo, pinta uma tecla, fecha o app; reabre e salva: é a MESMA animação, não uma cópia
await fresh(); await liveTab();
await card("espada-azul");
await page.locator('#liveKb [data-k="Q"]').click(); await sw("#34c759");
const editado = await liveField();
const antes = (await list("LiveModeGallery")).sort();
await reopen(); await liveTab();
check((await liveField()) === editado, "a edição sobrevive ao fechar");
await click("liveSave", 700);
const depois = (await list("LiveModeGallery")).sort();
check(depois.join("|") === antes.join("|"), `salvar depois de reabrir não duplica (apareceu: ${depois.filter((f) => !antes.includes(f))}; toast: ${await toast()})`);

// erro de envio: depois de consertar o arquivo, a linha de estado não pode continuar acusando erro
await fresh(); await liveTab();
await setLive("{quebrado");
await click("liveSend", 500);
check((await text("liveSvc")).includes("Corrija"), "avisa que não envia arquivo inválido");
await setLive(animation("consertado", "return [0,0,255];")); await wait(2000);
check(!(await text("liveSvc")).includes("Corrija"), `arquivo consertado: a linha de estado volta ao serviço (ficou "${await text("liveSvc")}")`);

// seleção do live não pode sobrar em tecla que sumiu ao trocar de layout
await fresh(); await size("100%"); await liveTab();
await page.locator('#liveKb [data-k="Num7"]').click(); await wait();
await openTab("Perfil 1"); await size("60%"); await liveTab();
const alvo = await text("edTarget");
check(alvo === "nenhuma tecla selecionada", `no 60% não há tecla selecionada do numérico (o alvo diz "${alvo}")`);
const texto = await liveField();
await sw("#ff3b30");
check(!(await liveField()).includes('"Num7"'), "escolher uma cor não pinta uma tecla que não aparece na tela");
