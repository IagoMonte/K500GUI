// Regressões de perda de dados (achados 1 a 7) contra o Go de verdade.

// (1) perfil estragado com rascunho: o app abre, avisa e não sobrescreve nada
await fresh();
await openTab("Jogos"); await paint(3);
await writeFile_("Profiles/Jogos/profile.json", "{quebrado");
await reopen();
check((await toast()).includes("Jogos"), "avisa do perfil estragado: " + (await toast()));
check((await readFile_("Profiles/Jogos/profile.json")) === "{quebrado", "não sobrescreve o estragado");
check((await tabs()).includes("Jogos 2") || (await tabs()).includes("Jogos"), "o rascunho continua acessível: " + (await tabs()));

// (1) carregamento que falha: nada é gravado
await fresh();
const antes = await readFile_("Profiles/Perfil 1/profile.json");
await ctl({ fail: { LoadSession: "disco ilegível" } });
await load();
await paint(5); await click("save"); await newProfile();
check((await readFile_("Profiles/Perfil 1/profile.json")) === antes && (await list("Profiles")).length === 3, "com o boot quebrado nada vai para o disco");
await ctl({ fail: {} });

// (2) pasta copiada à mão vira outro perfil e apagar a cópia não leva o original
await fresh();
await writeFile_("Profiles/Jogos copia/profile.json", await readFile_("Profiles/Jogos/profile.json"));
await reopen();
check((await tabs()).includes("Jogos") && (await tabs()).includes("Jogos copia"), "duas abas distintas: " + (await tabs()));
await openTab("Jogos copia"); await page.locator("#tabs [data-del]").click(); await answer("Apagar");
check(!!(await saved("Jogos")) && !(await saved("Jogos copia")), "apaga só a cópia");

// (3) remap em dois layouts salva e a sessão volta inteira
await fresh();
await key("RAlt").click(); await page.keyboard.press("KeyA"); await page.keyboard.press("Escape");
await size("100%");
await key("Num7").click(); await page.keyboard.press("KeyB"); await page.keyboard.press("Escape");
await click("save");
check(Object.keys((await saved("Perfil 1")).keyMap).length === 2, "salva os dois remaps: " + (await toast()));
await liveTab(); await setLive("{rascunho"); await reopen(); await liveTab();
check((await liveField()) === "{rascunho", "a sessão não é descartada");

// (4) com o modal aberto o resto da janela não responde ao teclado
await fresh();
await page.locator("#tabs [data-del]").click(); await wait();
for (let i = 0; i < 6; i++) await page.keyboard.press("Tab");
await page.keyboard.press("Enter"); await wait();
const aindaAberto = await modal();
if (aindaAberto) await answer("Apagar");
const nomes = await tabs();
check((await list("Profiles")).every((n) => nomes.includes(n)), "tela e disco concordam: " + nomes + " vs " + (await list("Profiles")));

// (5) texto não salvo do live mode não é trocado sem perguntar
await fresh(); await liveTab();
await setLive(animation("meu rascunho", "return [9,9,9];"));
await card("lava");
check(!!(await modal()), "a galeria pergunta antes de trocar");
await answer("Cancelar");
check((await liveField()).includes("meu rascunho"), "Cancelar mantém o texto");
await card("lava"); await answer("Salvar");
check((await list("LiveModeGallery")).includes("meu rascunho.k5live") && (await liveField()) === (await readFile_("LiveModeGallery/lava.k5live")), "Salvar guarda antes de trocar");

// (6) salvar a animação aberta regrava o arquivo dela, sem duplicar
await fresh(); await liveTab();
await card("lava");
const qtd = (await list("LiveModeGallery")).length;
await setLive((await liveField()).replace('"duration": ', '"duration": 1'));
await click("liveSave", 500);
check((await list("LiveModeGallery")).length === qtd, "não cria arquivo duplicado: " + (await list("LiveModeGallery")));

// (7) editar enquanto o Salvar está em voo não marca como salvo
await fresh();
await paint(5);
await ctl({ delay: { SaveProfile: 700 } });
await page.click("#save"); await paint(3); await wait(1200);
check((await saved("Perfil 1")).led.color === "#0a84ff" && (await dirty()), "a edição posterior continua como não salva");
await ctl({ delay: {} });
