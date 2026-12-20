// Regressões de travamento e usabilidade (achados 14 a 21).

// (14) laço infinito não congela a tela; (15) a fórmula não enxerga o app
await fresh();
await writeFile_("LiveModeGallery/trava.k5live", animation("trava", "while (true) {}"));
await writeFile_("LiveModeGallery/espiao.k5live", animation("espiao", "if (typeof window !== 'undefined' && window.go) window.go.main.App.DeleteProfile('Trabalho'); return [1,1,1];"));
await liveTab(); await wait(2000);
await setLive(animation("preso", "while (true) {}")); await wait(2000);
check((await text("liveErrors")).includes("não terminou"), "avisa do laço infinito: " + (await text("liveErrors")));
await openTab("Jogos");
check((await activeTab()) === "Jogos", "a janela continua respondendo");
check(!!(await saved("Trabalho")), "a fórmula da galeria não apaga perfis");
await liveTab(); await setLive(animation("ok", "return [0,0,255];"));
check((await litKeys()) > 40, "depois do travado o preview volta");

// (16) arquivo editado à mão: macro estranha não vira HTML nem some com o teclado
await fresh();
await writeFile_("state.json", JSON.stringify({ version: 1, session: { macros: [{ name: "<img src=x onerror=window.__pwn=1>" }] } }));
await reopen();
check((await page.locator("#kb .key").count()) > 50 && !(await page.evaluate(() => window.__pwn)), "teclado desenhado e nada executado");

// (17) arquivos válidos mas estranhos
await fresh(); await liveTab();
await setLive(JSON.stringify({ format: "k500gui-livemode", version: 1, name: "vazio", layers: [{ type: "frames", frames: [] }] }));
await page.click("#edCreate"); await wait(400);
check((await page.locator("#edStrip [data-frame]").count()) === 1, "camada vazia ganha um quadro");
await setLive(animation("nulo", "throw null;"));
check((await text("liveErrors")).includes("null"), "throw null aparece como erro");

// (19) com uma tecla selecionada o primeiro clique já vale
await fresh();
await key("Q").click(); await tab("Trabalho").click(); await wait();
check((await activeTab()) === "Trabalho", "troca de aba no primeiro clique");
await key("Q").click(); await page.locator("#sizeSeg button", { hasText: "65%" }).click(); await wait();
check((await session()).size === "65%", "troca de layout no primeiro clique");

// (20) depois de clicar num botão o remap pelo teclado continua valendo
await fresh();
await key("W").click(); await click("actionsToggle"); await page.keyboard.press("KeyE"); await wait();
check((await keyText("W")) === "E", "remapeia com o painel de ações aberto: " + (await keyText("W")));

// (21) cliques em sequência em + Perfil não geram nomes repetidos
await fresh();
await ctl({ delay: { SaveProfile: 300 } });
const mais = page.locator("#tabs .tab", { hasText: "+ Perfil" });
await mais.click(); await mais.click(); await mais.click(); await wait(1500);
const nomes = await tabs();
check(new Set(nomes).size === nomes.length && (await list("Profiles")).length === 4, "um perfil só e nomes únicos: " + nomes);
