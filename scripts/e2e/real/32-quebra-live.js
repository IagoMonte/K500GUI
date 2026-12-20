// Ataques ao live mode: texto recém-digitado, salvar por cima, worker reaproveitado.
const cor = (nome, rgb, extra = {}) => animation(nome, `return [${rgb}];`, { duration: 1, ...extra });

// A) digitar e clicar em "Enviar ao teclado" antes do atraso de 250 ms: vai o texto ANTIGO
await fresh(); await liveTab();
await setLive(cor("antiga", "255,255,255"));
await page.fill("#liveText", cor("nova", "0,0,0"));      // tudo apagado
await page.click("#liveSend"); await wait(1500);
let w = await world();
check(w.sends?.length === 1 && w.sends[0].litFirst === 0, `A: enviou a animação anterior à que está no campo (${w.sends?.[0]?.litFirst} teclas acesas)`);

// A2) o mesmo com o editor: o botão de quadros regrava o campo a partir do modo antigo
await fresh(); await liveTab();
await setLive(cor("antiga", "255,255,255"));
await page.fill("#liveText", cor("recem digitada", "1,2,3"));
await page.click("#edFill"); await wait(700);
check((await liveField()).includes("recem digitada"), "A2: o texto recém-digitado foi trocado pelo anterior ao usar o editor");

// B) dois cliques em Salvar (150 ms) com nome já usado: substitui antes de dar tempo de ler o aviso
await fresh(); await liveTab();
const lava = await readFile_("LiveModeGallery/lava.k5live");
await setLive(cor("Lava", "9,9,9"));
const botao = await page.locator("#liveSave").boundingBox();
await page.click("#liveSave"); await wait(150); await page.mouse.click(botao.x + 5, botao.y + 5); await wait(900);   // o 2º clique cai no fundo do modal
check((await readFile_("LiveModeGallery/lava.k5live")) === lava, "B: dois cliques seguidos em Salvar sobrescreveu a lava.k5live");

// C) cópia à mão na galeria (mesmo "name"): Desfazer + Salvar grava um arquivo por cima do outro
await fresh();
await writeFile_("LiveModeGallery/a.k5live", cor("Igual", "10,0,0"));
await writeFile_("LiveModeGallery/b.k5live", cor("Igual", "0,10,0"));
await liveTab();
await card("a"); await card("b");
await click("edUndo", 500);                              // volta o texto de "a"
await click("liveSave", 700);
check((await readFile_("LiveModeGallery/b.k5live")) === cor("Igual", "0,10,0"), "C: depois de Desfazer, Salvar escreveu o conteúdo de a.k5live em b.k5live");

// D) uma fórmula que mexe nos globais não pode estragar o envio da animação seguinte
await fresh(); await liveTab();
await setLive(animation("veneno", "Math.round = () => 0; return [255,255,255];", { duration: 1 }));
await click("liveSend", 1500);
await setLive(cor("limpa", "255,255,255"));
await click("liveSend", 1500);
w = await world();
check(w.sends?.length === 2 && w.sends[1].litFirst > 50, `D: a animação limpa saiu apagada depois da outra (${w.sends?.[1]?.litFirst} teclas)`);

// E) laço infinito no envio: a tela segue viva e o Aplicar funciona
await fresh(); await liveTab();
await setLive(animation("preso", "while (true) {}"));
await page.click("#liveSend"); await wait(500);
await openTab("Trabalho"); await click("apply", 900);
check((await activeTab()) === "Trabalho" && (await world()).writes?.length === 3, "E: a janela continua usável durante o envio travado: " + (await toast()));

// F) arquivos tortos na galeria não derrubam a lista nem as prévias
await fresh();
await writeFile_("LiveModeGallery/lixo.k5live", "{");
await writeFile_("LiveModeGallery/nulo.k5live", "null");
await writeFile_("LiveModeGallery/camada.k5live", JSON.stringify({ format: "k500gui-livemode", version: 1, layers: [null] }));
await writeFile_("LiveModeGallery/\"><img src=x onerror=window.__pwn=1>.k5live", cor("x", "1,1,1"));
await liveTab(); await wait(800);
check((await gallery()).length >= 9 && !(await page.evaluate(() => window.__pwn)), "F: galeria lista tudo sem executar nomes: " + (await gallery()).length);
