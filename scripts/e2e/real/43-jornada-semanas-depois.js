// Jornada, ato 4 (semanas depois): trocar de teclado/layout, arrumar o perfil de fábrica com macros, deixar coisas
// pela metade e voltar várias vezes. O que ficou precisa voltar idêntico, na tela, no disco e no teclado.
const until = async (fn, ms = 6000) => { const fim = Date.now() + ms; for (;;) { if (await fn()) return true; if (Date.now() > fim) return false; await wait(80); } };
const aperta = async (id, re) => { await page.evaluate(() => { document.getElementById("toast").textContent = ""; }); await page.click("#" + id); await until(async () => re.test(await toast())); return toast(); };
const aplicar = (id = "apply") => aperta(id, /Aplicado ao teclado|Não aplicado/);
const salvar = () => aperta("save", /Salvo|Não salvou/);
const guardar = () => aperta("liveSave", /Salva:|Não salvou|Corrija/);
const writes = async () => (await world()).writes?.length || 0;
const hexes = async (dir) => (await Promise.all(["KEY_MAP", "RGB_COLOR", "RGB_EFFECT"].map((f) => readFile_(`${dir}/${f}.hex`)))).join("|");
const arquivo = (f) => readFile_(`LiveModeGallery/${f}.k5live`);
const macros = () => page.evaluate(() => [...document.querySelectorAll("#macroList .macro span")].map((s) => s.textContent).join("|"));
const disco = async () => { const o = {}; for (const p of await list("Profiles")) for (const f of await list("Profiles/" + p)) o[p + "/" + f] = await readFile_(`Profiles/${p}/${f}`); for (const f of await list("LiveModeGallery")) o["G/" + f] = await arquivo(f.replace(/\.k5live$/, "")); return JSON.stringify(Object.entries(o).sort()); };
const foto = () => page.evaluate(() => JSON.stringify({
  abas: [...document.querySelectorAll("#tabs .tab")].map((t) => t.textContent),
  tam: [...document.querySelectorAll("#sizeSeg button")].find((b) => b.className.includes("bg-accent"))?.textContent,
  teclas: [...document.querySelectorAll("#kb .key")].map((k) => k.dataset.k + ":" + k.textContent + ":" + k.style.getPropertyValue("--glow")),
  macros: document.getElementById("macroList").textContent, sujo: document.getElementById("dirty").textContent,
  modo: document.getElementById("ledMode").value, live: document.getElementById("liveText").value,
}));

await fresh();
// ---- semana 1: o Jogos de fábrica aplica com as macros (4 pacotes); depois ele arruma as macros ----
await openTab("Jogos");
let msg = await aplicar();
check((await writes()) === 4 && msg.includes("Aplicado"), "macro vinculada grava macros + KEY_MAP + cor + efeito: " + msg);
await ctl({ advance: 6 });
for (const nome of ["Copiar + Colar", "Combo Q-W-E"]) { await page.locator(".macro", { hasText: nome }).click(); await wait(); await page.locator('#macroDetail [data-act="del"]').click(); await wait(500); }
check((await macros()) === "Enter duplo", "excluiu as duas macros: " + (await macros()));
check(Object.keys((await saved("Jogos")).binds).length === 0 && !(await dirty()), "vínculos saíram do disco");
check((await list("Profiles/Jogos")).length === 4, "agora o Jogos tem .hex: " + (await list("Profiles/Jogos")));
msg = await aplicar();
check((await writes()) === 7 && (await hexes("export/2-Jogos")) === (await hexes("Profiles/Jogos")), "aplica o salvo: " + msg);

// ---- semana 2: teclado maior emprestado, remapeia uma tecla F e volta ao 60% ----
await size("100%");
check(!(await dirty()) && (await until(async () => (await session()).size === "100%")), "layout é global e guardado na hora");
await key("F9").click(); await page.keyboard.press("KeyM"); await page.keyboard.press("Escape"); await wait();
await salvar();
await ctl({ advance: 6 });
msg = await aplicar();
const no100 = await hexes("export/2-Jogos");
check((await writes()) === 10 && no100 === (await hexes("Profiles/Jogos")), "100%: teclado = salvo: " + msg);
await size("60%"); await ctl({ advance: 6 });
msg = await aplicar();
check((await writes()) === 13 && msg.includes("Fora deste layout") && msg.includes("F9"), "avisa que o F9 não vai no 60%: " + msg);
check((await hexes("export/2-Jogos")) !== no100 && (await saved("Jogos")).keyMap.F9 === "key.M", "o remap do F9 continua guardado");
await size("100%");
check((await keyText("F9")) === "M", "volta ao 100% e o F9 continua M: " + (await keyText("F9")));
await size("65%");

// ---- semana 3: uma animação própria, a partir de um exemplo ----
await liveTab();
await card("aurora");
await setLive((await liveField()).replace(/"name": "Aurora"/, '"name": "Aurora da noite"'));
msg = await guardar();
check(msg === "Salva: Aurora da noite", "salva a cópia: " + msg);
const aurora = await arquivo("Aurora da noite");

// ---- deixa um perfil e uma animação pela metade e some por uns dias ----
await page.locator('#liveKb [data-k="Esc"], #liveKb [data-k="`"]').first().click();
await page.locator('#edSwatches [data-c="#ffd60a"]').click(); await wait(400);
const metade = await liveField();
await openTab("Trabalho"); await paint(3);
await until(async () => (await session()).draft?.led.color === "#34c759" && (await session()).liveText === metade);
const antes = { tela: await foto(), disco: await disco(), sessao: JSON.stringify(await session()) };
for (let dia = 1; dia <= 3; dia++) {
  await reopen();
  check((await foto()) === antes.tela, `volta ${dia}: tela idêntica`);
  check((await disco()) === antes.disco, `volta ${dia}: perfis e galeria idênticos`);
  check(JSON.stringify(await session()) === antes.sessao, `volta ${dia}: state.json idêntico`);
}
check((await activeTab()) === "Trabalho" && (await dirty()) && (await writes()) === 13, "no mesmo perfil, sem gravar nada sozinho");

// termina o perfil
msg = await aplicar("applySave");
check((await writes()) === 16 && msg.startsWith("Salvo.") && (await hexes("export/3-Trabalho")) === (await hexes("Profiles/Trabalho")), "termina o Trabalho: " + msg);
// termina a animação: salvar depois de reabrir regrava a MESMA, sem pergunta nem cópia
await liveTab();
check((await liveField()) === metade, "a animação pela metade está lá");
const quantas = (await list("LiveModeGallery")).length;
msg = await guardar();
check(msg === "Salva: Aurora da noite" && !(await modal()) && (await list("LiveModeGallery")).length === quantas, "regrava o mesmo arquivo: " + msg);
check((await arquivo("Aurora da noite")) === metade && aurora !== metade, "com o ajuste dentro");

// quer outra com o mesmo nome: texto novo por cima, o app pergunta antes de substituir
await card("lava");
await setLive((await liveField()).replace(/"name": "Lava"/, '"name": "Aurora da noite"'));
await page.click("#liveSave"); await until(async () => !!(await modal()));
check((await modal())?.includes("Substituir"), "nome de outra animação pergunta: " + (await modal()));
await answer("Cancelar");
check((await arquivo("Aurora da noite")) === metade, "Cancelar preserva a antiga");
// abrir outra com esse texto sem salvar: Salvar -> Substituir? -> Cancelar mantém tudo
await card("zika"); await answer("Salvar"); await until(async () => (await modal())?.includes("Substituir"));
await answer("Cancelar");
check((await liveField()).includes('"Aurora da noite"') && (await arquivo("Aurora da noite")) === metade, "desistir da substituição não perde o texto nem o arquivo");
await card("zika"); await answer("Descartar");
check((await liveField()).includes("Zika"), "Descartar abre a outra");
await click("edUndo");
check((await liveField()).includes('"Aurora da noite"'), "Desfazer traz o texto descartado de volta");

// ---- fim: enxuga os perfis até sobrar um ----
await openTab("Perfil 1"); await page.locator("#tabs [data-del]").click(); await answer("Apagar"); await wait();
await openTab("Jogos"); await page.locator("#tabs [data-del]").click(); await answer("Apagar"); await wait();
check((await tabs()).join("|") === "Trabalho|+ Perfil|Live mode" && (await page.locator("#tabs [data-del]").count()) === 0, "o último não pode ser apagado: " + (await tabs()));
check((await list("Profiles")).join() === "Trabalho" && (await writes()) === 16, "disco só com ele e o teclado igual");
await reopen();
check((await tabs()).join("|") === "Trabalho|+ Perfil|Live mode" && (await macros()) === "Enter duplo" && !(await dirty()), "os de fábrica não voltam: " + (await tabs()));
check((await arquivo("Aurora da noite")) === metade && (await list("LiveModeGallery")).length === quantas, "a galeria continua como deixada");
