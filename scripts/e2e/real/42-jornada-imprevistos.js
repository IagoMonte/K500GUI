// Jornada, ato 3 (imprevistos): teclado desconectado, falha no meio, permissão do USB, esquecer de salvar,
// fechar o app no meio, renomear e apagar. A cada etapa: tela, disco e teclado.
const until = async (fn, ms = 6000) => { const fim = Date.now() + ms; for (;;) { if (await fn()) return true; if (Date.now() > fim) return false; await wait(80); } };
const aperta = async (id, re) => { await page.evaluate(() => { document.getElementById("toast").textContent = ""; }); await page.click("#" + id); await until(async () => re.test(await toast())); return toast(); };
const aplicar = (id = "apply") => aperta(id, /Aplicado ao teclado|Não aplicado/);
const pedePermissao = async () => { await page.click("#apply"); return until(async () => (await modal())?.includes("Permissão")); };
const resposta = async (label) => { await page.evaluate(() => { document.getElementById("toast").textContent = ""; }); await answer(label); await until(async () => /Aplicado ao teclado|Não aplicado/.test(await toast())); return toast(); };
const writes = async () => (await world()).writes?.length || 0;
const hexes = async (dir) => (await Promise.all(["KEY_MAP", "RGB_COLOR", "RGB_EFFECT"].map((f) => readFile_(`${dir}/${f}.hex`)))).join("|");
const regra = () => page.locator("#removeRule").isVisible();

await fresh();
await openTab("Trabalho");

// ---- teclado fora da tomada ----
await paint(4); // turquesa
await ctl({ usb: "nodevice" });
let msg = await aplicar();
check(msg.includes("Não aplicado") && (await writes()) === 0, "desconectado: avisa e nada vai: " + msg);
check((await dirty()) && (await saved("Trabalho")).led.color === "#ffffff", "o rascunho fica e o disco não muda");
check((await session()).draft?.led.color === "#00c7be", "rascunho no state.json");
await ctl({ usb: "ok" }); // plugou de novo, sem esperar: nada tinha chegado ao teclado
msg = await aplicar();
check((await writes()) === 3 && msg.includes("Aplicado ao teclado"), "reconectado aplica na hora: " + msg);
const bom = await hexes("export/3-Trabalho");

// ---- cabo falha no meio da gravação ----
await ctl({ usb: "partial", advance: 6 });
await paint(1);
msg = await aplicar("applySave");
check(msg.startsWith("Salvo.") && msg.includes("parcial"), "diz que salvou e que a flash ficou parcial: " + msg);
check((await writes()) === 4, "só 1 pacote chegou: " + (await writes()));
check((await saved("Trabalho")).led.color === "#ff9500" && !(await dirty()), "salvo mesmo assim");
await ctl({ usb: "ok" });
msg = await aplicar();
check((await writes()) === 4 && msg.includes("Não aplicado"), "tentar de novo na hora respeita o intervalo da flash: " + msg);
await ctl({ advance: 6 });
msg = await aplicar();
check((await writes()) === 7 && (await hexes("export/3-Trabalho")) === (await hexes("Profiles/Trabalho")) && (await hexes("export/3-Trabalho")) !== bom, "regravou o perfil inteiro: " + msg);

// ---- permissão do USB: cancela; fecha o app com o modal aberto; só desta vez; regra permanente ----
await ctl({ usb: "permission", advance: 6 });
await paint(6);
check(await pedePermissao(), "abre o modal de permissão");
msg = await resposta("Cancelar");
check(msg.includes("Não aplicado") && (await writes()) === 7 && (await dirty()), "Cancelar: nada vai, rascunho fica: " + msg);
await ctl({ advance: 6 });
check(await pedePermissao(), "pede de novo");
await reopen(); // fechou o app no meio da pergunta
check(!(await modal()) && (await activeTab()) === "Trabalho" && (await dirty()), "reabre sem modal, com o rascunho: " + (await modal()));
check((await writes()) === 7 && (await saved("Trabalho")).led.color === "#ff9500", "nada foi gravado");
check(await pedePermissao(), "pede permissão no app reaberto");
msg = await resposta("Só desta vez");
check((await writes()) === 10 && msg.includes("Aplicado ao teclado"), "só desta vez grava: " + msg);
check(!(await regra()), "sem regra instalada não há botão de remover");
// no dia seguinte o auxiliar elevado já não existe
await reopen(); await ctl({ usb: "permission" });
check(await pedePermissao(), "no dia seguinte pede de novo");
msg = await resposta("Instalar regra permanente");
check((await writes()) === 13 && msg.includes("Aplicado ao teclado"), "regra permanente grava: " + msg);
// BUG: visual.md diz que "Remover regra de acesso" aparece se a regra existe; só aparece depois de reabrir o app
check(await until(regra, 2000), "BUG: regra recém instalada pelo modal e o botão 'Remover regra de acesso' não aparece");
await reopen();
check(await regra(), "reaberto mostra o botão");

// ---- esqueceu de salvar ----
await openTab("Jogos");
check((await modal())?.includes("Trabalho"), "Trabalho ainda está sem salvar: pergunta");
await page.keyboard.press("Escape"); await wait(300);
check((await activeTab()) === "Trabalho" && (await dirty()), "Esc cancela e fica");
await newProfile();
check((await modal())?.includes("Trabalho") && (await list("Profiles")).length === 3, "+ Perfil também pergunta antes de criar");
await answer("Salvar"); await until(async () => (await activeTab()) === "Perfil 4");
check((await saved("Trabalho")).led.color === "#bf5af2" && !!(await saved("Perfil 4")), "salvou Trabalho e criou o novo");
check((await writes()) === 13, "nada disso grava a flash");

// ---- fechou o app no meio da edição (perfil e animação) ----
await paint(2);
await key("Caps").click(); await page.keyboard.press("KeyJ"); await page.keyboard.press("Escape"); await wait();
await liveTab();
check(!(await modal()), "ir ao Live mode não pergunta");
const pela_metade = '{ "format": "k500gui-livemode", "version": 1, "name": "pela metade", "layers": [';
await page.fill("#liveText", pela_metade); // fecha antes mesmo de o texto ser aplicado
await reopen();
check((await activeTab()) === "Perfil 4" && (await dirty()) && (await keyText("Caps")) === "J", "perfil volta como estava: " + (await keyText("Caps")));
check((await saved("Perfil 4")).led.color === "#34c759", "o salvo continua o de antes");
await liveTab();
check((await liveField()) === pela_metade, "o texto pela metade volta");
check((await text("liveStatus")).includes("arquivo inválido"), "e a tela diz que está inválido: " + (await text("liveStatus")));
check(!(await list("LiveModeGallery")).some((f) => f.includes("metade")), "nada foi salvo na galeria sozinho");

// ---- renomear ----
await openTab("Perfil 4");
await rename("Perfil 4", "Trabalho");
check((await tabs()).includes("Perfil 4") && (await saved("Trabalho")).led.color === "#bf5af2", "nome repetido recusado: " + (await toast()));
await rename("Perfil 4", null); // desistiu no prompt
check((await tabs()).includes("Perfil 4"), "cancelar o prompt não muda nada");
await rename("Perfil 4", "OBS/Gravação");
check((await activeTab()) === "OBS/Gravação" && (await dirty()), "renomeia mantendo o rascunho: " + (await activeTab()));
check((await list("Profiles")).includes("OBS_Gravação") && (await saved("OBS_Gravação")).name === "OBS/Gravação", "pasta com nome seguro: " + (await list("Profiles")));
await reopen();
check((await tabs()).join("|") === "Perfil 1|Jogos|Trabalho|OBS/Gravação|+ Perfil|Live mode" && (await dirty()) && (await keyText("Caps")) === "J", "o nome com barra e o rascunho voltam: " + (await tabs()) + " " + (await toast()));
await ctl({ advance: 6 });
msg = await aplicar();
check((await writes()) === 16 && (await list("export")).includes("4-OBS_Grava__o"), "aplica o renomeado: " + msg + " " + (await list("export")));

// ---- apagar ----
await page.locator("#tabs [data-del]").click(); await wait();
check((await modal())?.includes("OBS/Gravação"), "pergunta antes de apagar");
await page.keyboard.press("Enter"); await wait(300); // foco no Cancelar: Enter não apaga
check(!(await modal()) && (await tabs()).includes("OBS/Gravação") && !!(await saved("OBS_Gravação")), "Enter não apaga");
await page.locator("#tabs [data-del]").click(); await answer("Apagar");
check(await until(async () => !(await session()).draft), "o rascunho morre junto");
check(!(await tabs()).includes("OBS/Gravação") && (await list("Profiles")).sort().join("|") === "Jogos|Perfil 1|Trabalho" && !(await dirty()), "sumiu da tela e do disco: " + (await list("Profiles")));
check((await writes()) === 16, "apagar não mexe no teclado");
await reopen();
check((await tabs()).join("|") === "Perfil 1|Jogos|Trabalho|+ Perfil|Live mode", "não ressuscita: " + (await tabs()));
await newProfile();
check((await activeTab()) === "Perfil 4" && (await saved("Perfil 4")).keyMap && Object.keys((await saved("Perfil 4")).keyMap).length === 0, "o próximo perfil nasce limpo");

// ---- live sem permissão: avisa, nada toca; resolvido, envia ----
await liveTab();
await setLive(animation("alerta", "return [255,0,0];", { fps: 10, duration: 1 }));
await ctl({ usb: "permission" });
await click("liveSend", 100);
check(await until(async () => !!(await modal())), "sem permissão o envio abre o modal");
await answer("Cancelar");
await until(async () => (await text("liveSvc")).includes("permissão não concedida"));
check((await text("liveSvc")).includes("permissão não concedida") && !(await world()).playing, "erro na linha de estado: " + (await text("liveSvc")));
await ctl({ usb: "ok" });
await click("liveSend", 100);
check(await until(async () => (await world()).playing) && (await world()).sends[0].frames === 10, "depois envia");
check(await until(async () => (await text("liveSvc")).startsWith("Tocando")), "o erro sai da linha de estado: " + (await text("liveSvc")));

// Permissão pedida pelo envio ao vivo: o mesmo modal, e o envio segue depois da regra.
await fresh();
await ctl({ usb: "permission" });
await liveTab(); await setLive(animation("azul", "return [0,0,255];", { duration: 1 }));
await page.click("#liveSend"); await wait(900);
check((await modal())?.includes("Permissão"), "o envio ao vivo pede a permissão");
await answer("Instalar regra permanente"); await wait(900);
check((await world()).sends?.length === 1, "depois da regra o live é enviado: " + (await text("liveSvc")));
