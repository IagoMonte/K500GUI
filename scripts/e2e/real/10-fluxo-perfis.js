// Jornada longa de um usuário com perfis: criar, renomear, pintar, remapear, trocar layout, salvar, aplicar,
// descartar e apagar, fechando o app no meio. A cada passo a tela, o disco e o teclado falso precisam concordar.
const RED = "#ff3b30", GREEN = "#34c759", BLUE = "#0a84ff", PURPLE = "#bf5af2", YELLOW = "#ffd60a";
// o diálogo nativo prompt() trava o dev-browser: responde dentro da página (o duplo clique é o de verdade)
const renomear = async (name, to) => { await page.evaluate((t) => { window.prompt = () => t; }, to); await tab(name).dblclick(); await wait(300); };
const writes = async () => (await world()).writes?.length || 0;

await fresh();
check((await tabs()).join("|").startsWith("Perfil 1|Jogos|Trabalho"), "abas de fábrica: " + (await tabs()));

// cria o perfil do jogo e dá um nome (o perfil novo já nasce salvo)
await newProfile();
check((await activeTab()) === "Perfil 4" && !!(await saved("Perfil 4")) && !(await dirty()), "perfil novo já nasce salvo");
await renomear("Perfil 4", "Valorant");
check(!!(await saved("Valorant")) && !(await saved("Perfil 4")), "renomear move a pasta: " + (await list("Profiles")));

// pinta o teclado todo, depois WASD (seleção com Ctrl) e remapeia Caps -> LCtrl pela lista de ações
await paint(5);
// arrastando (o Ctrl+clique está quebrado: ver 13-fluxo-selecao-foco)
const centro = async (k) => { const r = await key(k).boundingBox(); return [r.x + r.width / 2, r.y + r.height / 2]; };
await page.mouse.move(...(await centro("W"))); await page.mouse.down();
for (const k of ["S", "A", "S", "D"]) await page.mouse.move(...(await centro(k)), { steps: 8 });
await page.mouse.up();
await wait();
check((await text("colorLbl")) === "4 teclas", "alvo da cor mostra 4 teclas: " + (await text("colorLbl")));
await paint(0);
await page.keyboard.press("Escape"); await wait();
await key("Caps").click(); await wait();
await click("actionsToggle");
await page.fill("#actQ", "mod.LCtrl"); await wait();
const acoes = await page.locator("#actList button").count();
check(acoes >= 1, "a busca acha a ação de Ctrl esquerdo: " + acoes);
await page.locator("#actList button").first().click(); await wait();
await click("actionsToggle");
await page.keyboard.press("Escape"); await wait();
check(await dirty(), "há mudanças não salvas");
check((await saved("Valorant")).led.color === GREEN, "o disco ainda não mudou");

// fecha sem salvar: tudo volta como rascunho
await reopen();
check((await activeTab()) === "Valorant" && (await dirty()), "reabre no perfil com rascunho: " + (await activeTab()));
check((await keyText("Caps")) !== "Caps", "o remap continua na tela: " + (await keyText("Caps")));
check((await session()).draft?.led.keys.D === RED, "rascunho guarda as cores por tecla");

// testa no teclado sem salvar
await click("apply", 800);
check((await writes()) === 3, "Aplicar manda 3 pacotes: " + (await toast()));
check((await saved("Valorant")).led.color === GREEN && (await dirty()), "Aplicar não salva");

// tenta ir para outro perfil: cancela, depois descarta
await openTab("Trabalho");
check((await modal())?.includes("Valorant"), "pergunta antes de sair do rascunho");
await answer("Cancelar");
check((await activeTab()) === "Valorant" && (await dirty()), "Cancelar fica onde estava");
await openTab("Trabalho"); await answer("Descartar");
check((await activeTab()) === "Trabalho" && !(await dirty()), "Descartar troca de aba");
await openTab("Valorant");
check((await keyText("Caps")) === "Caps" && !(await dirty()), "descartado de verdade: " + (await keyText("Caps")));

// refaz e agora usa "Aplicar e salvar"
await paint(6);
await key("Caps").click(); await page.keyboard.press("KeyJ"); await page.keyboard.press("Escape"); await wait();
await ctl({ advance: 10 });
await click("applySave", 1000);
let v = await saved("Valorant");
check((await writes()) === 6 && v.led.color === PURPLE && v.keyMap.Caps && !(await dirty()), "aplicou e salvou: " + (await toast()));
check((await list("Profiles/Valorant")).includes("KEY_MAP.hex"), "a pasta tem os .hex: " + (await list("Profiles/Valorant")));

// troca o layout (global, não suja o perfil) e remapeia uma tecla que só existe no 100%
await size("100%");
check(!(await dirty()), "trocar layout não suja o perfil");
await key("F9").click(); await page.keyboard.press("KeyM"); await page.keyboard.press("Escape"); await wait();
await click("save");
await size("60%");
await reopen();
v = await saved("Valorant");
check(v.keyMap.F9 && v.keyMap.Caps, "os dois remaps ficam salvos: " + JSON.stringify(v.keyMap));
check((await session()).size === "60%" && (await activeTab()) === "Valorant", "layout e aba voltam");

// brilho/modo + Redefinir
await page.selectOption("#ledMode", "wave"); await wait();
await page.fill("#bri", "1"); await wait();
check(await dirty(), "modo e brilho sujam o perfil");
await click("reset");
check(!(await dirty()) && (await page.inputValue("#ledMode")) === "static" && (await page.inputValue("#bri")) === "3", "Redefinir volta ao salvo");

// renomeia com rascunho: o rascunho acompanha o nome novo
await paint(2);
await renomear("Valorant", "CS: GO 2");
check((await tabs()).includes("CS: GO 2") && (await dirty()), "renomeia mantendo o rascunho");
await reopen();
check((await activeTab()) === "CS: GO 2" && (await dirty()) && (await session()).draft?.led.color === YELLOW, "rascunho renomeado sobrevive: " + (await tabs()) + " " + (await toast()));
check((await tabs()).join("|") === "Perfil 1|Jogos|Trabalho|CS: GO 2|+ Perfil|Live mode", "sem perfis duplicados: " + (await tabs()));

// nome repetido é recusado
await renomear("CS: GO 2", "Jogos");
check((await tabs()).includes("CS: GO 2") && (await saved("Jogos")).led.color === BLUE, "não passa por cima de Jogos: " + (await toast()));

// apaga com rascunho: pergunta, remove a pasta e o teclado não recebe nada
const antes = await writes();
await page.locator("#tabs [data-del]").click(); await wait();
await answer("Cancelar");
check((await tabs()).includes("CS: GO 2"), "Cancelar não apaga");
await page.locator("#tabs [data-del]").click(); await answer("Apagar");
await reopen();
check(!(await tabs()).includes("CS: GO 2") && (await list("Profiles")).length === 3, "apagado do disco e da tela: " + (await list("Profiles")));
check(!(await dirty()) && (await writes()) === antes, "o rascunho morre junto e o teclado não muda");
