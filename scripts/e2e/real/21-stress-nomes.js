// Stress de nomes de perfil: longos, unicode, emoji, parecidos. Nada pode se perder nem sobrescrever outro.
// o prompt() nativo trava o dev-browser: o cenário responde por window.prompt
const renomear = async (de, para) => { await page.evaluate((v) => { window.prompt = () => v; }, para); await tab(de).dblclick(); await wait(350); };
await fresh();

// longo (300 caracteres): a pasta é cortada, o nome fica inteiro e volta ao reabrir
const longo = "L".repeat(300);
await newProfile();
await renomear("Perfil 4", longo);
check((await tabs()).includes(longo), "aceita nome longo: " + (await toast()));
check((await list("Profiles")).includes("L".repeat(60)), "pasta cortada em 60: " + (await list("Profiles")));
await paint(2); await click("save"); await reopen();
check((await tabs()).includes(longo), "o nome longo volta inteiro ao reabrir");
check((await activeTab()) === longo, "a aba aberta continua sendo a do nome longo");

// outro nome com o mesmo começo cai na mesma pasta: recusa em voz alta
await openTab("Trabalho");
await renomear("Trabalho", "L".repeat(100));
check((await tabs()).includes("Trabalho") && (await toast()).includes("já existe"), "colisão por corte é recusada: " + (await toast()));
check((await saved("L".repeat(60))).name === longo, "o perfil longo não foi sobrescrito");

// letras de 4 bytes (o nome do arquivo não pode estourar 255 bytes)
const negrito = "𝐀".repeat(80);
await renomear("Trabalho", negrito);
check((await tabs()).includes(negrito), "letras de 4 bytes: " + (await toast()));

// unicode legítimo
for (const [de, para] of [["Perfil 1", "日本語のプロファイル"], ["日本語のプロファイル", "العربية"], ["العربية", "🎮 Jogo noturno 🌙"]]) {
  await openTab(de); await renomear(de, para);
  check((await tabs()).includes(para), `renomeia ${de} -> ${para}: ` + (await toast()));
}
// só emoji / só pontuação / caminho: recusa com motivo
await openTab("Jogos");
for (const ruim of ["🎮🎮🎮", "..", "../..", "////"]) {
  await renomear("Jogos", ruim);
  check((await tabs()).includes("Jogos") && (await toast()).startsWith("Não renomeou"), `recusa ${ruim}: ` + (await toast()));
}
// sósias: invisível e pontuação caem na pasta "Jogos"; cirílico é outro perfil de verdade
await newProfile();
const novo = await activeTab();
for (const sosia of ["Jogos​", "Jogos!", "(Jogos)"]) {
  await renomear(novo, sosia);
  check((await tabs()).includes(novo) && (await toast()).includes("já existe"), `sósia ${JSON.stringify(sosia)} recusado: ` + (await toast()));
}
await renomear(novo, "Jogоs");
check((await tabs()).includes("Jogоs") && !!(await saved("Jogos")), "sósia cirílico convive com o original");

// HTML no nome não executa (aba, modal, toast)
await renomear("Jogоs", '<img src=x onerror="window.__pwn=1">');
await paint(1); await tab("Jogos").click(); await wait(400);
check((await modal())?.includes("<img"), "modal mostra o nome como texto");
await answer("Salvar");
check(!(await page.evaluate(() => window.__pwn)), "nome com HTML não executa");

const antes = await tabs();
await reopen();
check(JSON.stringify(await tabs()) === JSON.stringify(antes), "todas as abas voltam na mesma ordem: " + (await tabs()));
check(!(await toast()).includes("não"), "reabre sem avisos: " + (await toast()));
