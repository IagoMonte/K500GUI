// Editar a animação A, clicar no card de A e responder "Salvar": o campo tem de ficar com o que acabou
// de ser salvo, não com a versão velha do card (e um segundo Salvar não pode desfazer o primeiro).
await fresh();
const velho = animation("minha", "return '#ff0000';");
const novo = animation("minha", "return '#00ff00';");
await writeFile_("LiveModeGallery/minha.k5live", velho);
await liveTab();
await card("minha");
await setLive(novo);
await card("minha");
check((await modal()) === "A animação atual não está salva", "esperava a pergunta, veio " + (await modal()));
await answer("Salvar");
await wait(500);
check((await readFile_("LiveModeGallery/minha.k5live")) === novo, "o Salvar não gravou o texto novo");
check((await liveField()) === novo, "depois de Salvar, o campo voltou para a versão antiga");
await click("liveSave", 600);
check((await readFile_("LiveModeGallery/minha.k5live")) === novo, "um segundo Salvar regravou a versão antiga por cima (sem perguntar)");
