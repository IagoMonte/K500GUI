// Jornada, ato 1 (primeiro dia): abrir pela primeira vez, montar os perfis de jogo, trabalho e edição de vídeo
// (cor por tecla, efeito, remap), testar com Aplicar e ficar ou descartar. A cada etapa: tela, disco e teclado.
const until = async (fn, ms = 6000) => { const fim = Date.now() + ms; for (;;) { if (await fn()) return true; if (Date.now() > fim) return false; await wait(80); } };
const aperta = async (id, re) => { await page.evaluate(() => { document.getElementById("toast").textContent = ""; }); await page.click("#" + id); await until(async () => re.test(await toast())); return toast(); };
const aplicar = (id = "apply") => aperta(id, /Aplicado ao teclado|Não aplicado/);
const salvar = () => aperta("save", /Salvo|Não salvou/);
const writes = async () => (await world()).writes || [];
const sel = () => page.evaluate(() => [...document.querySelectorAll("#kb .key.sel")].map((k) => k.dataset.k).sort().join(" "));

// leitura dos .hex (firmware/FORMATO.md): o que o teclado recebeu precisa dizer o que a tela diz
const FILES = ["KEY_MAP", "RGB_COLOR", "RGB_EFFECT"];
const CELL = { Q: [1, 2], W: [2, 2], A: [1, 3], S: [2, 3], D: [3, 3], J: [7, 3], K: [8, 3], L: [9, 3], Caps: [0, 3], Space: [5, 5], "]": [12, 2] };
const hex = async (dir, f) => ((await readFile_(`${dir}/${f}.hex`)) || "").trim().split(/\s+/).map((x) => parseInt(x, 16));
const iguais = async (a, b) => { for (const f of FILES) { const x = await readFile_(`${a}/${f}.hex`); if (!x || x !== (await readFile_(`${b}/${f}.hex`))) return false; } return true; };
const corEm = async (dir, id) => { const p = await hex(dir, "RGB_COLOR"); let [c, l] = CELL[id]; if (l === 4 && c >= 1 && c <= 12) c++; const i = l * 21 + c; return [p[260 + i], p[134 + i], p[8 + i]].join(); };
const led = (cor, bri) => [1, 3, 5].map((i) => { const c = parseInt(cor.slice(i, i + 2), 16); return c ? Math.max(1, Math.floor(Math.pow(c / 255, 2.2) * 255 * [0, 0.047, 0.218, 0.531, 1][bri] + 0.5)) : 0; }).join();
const teclaEm = async (dir, id) => { const p = await hex(dir, "KEY_MAP"), [c, l] = CELL[id], o = 12 + 4 * (c * 6 + ((l + 5) % 6)); return p.slice(o, o + 4).join(); };
const efeitoEm = async (dir) => { const p = await hex(dir, "RGB_EFFECT"); return { modo: p[20], id: p[21], vel: p[39] >> 4, bri: p[39] & 15 }; };

const foto = () => page.evaluate(() => JSON.stringify({
  teclas: [...document.querySelectorAll("#kb .key")].map((k) => k.dataset.k + ":" + k.textContent + ":" + k.style.getPropertyValue("--glow")),
  modo: document.getElementById("ledMode").value, bri: document.getElementById("bri").value, vel: document.getElementById("spd").value,
  sujo: document.getElementById("dirty").textContent,
}));
const disco = async () => { const o = {}; for (const p of await list("Profiles")) for (const f of await list("Profiles/" + p)) o[p + "/" + f] = await readFile_(`Profiles/${p}/${f}`); for (const f of await list("LiveModeGallery")) o["G/" + f] = await readFile_("LiveModeGallery/" + f); return JSON.stringify(Object.entries(o).sort()); };

// ---- primeiro lançamento ----
await fresh();
check((await tabs()).join("|") === "Perfil 1|Jogos|Trabalho|+ Perfil|Live mode" && (await activeTab()) === "Perfil 1" && !(await dirty()), "tela de fábrica: " + (await tabs()));
check((await list("Profiles")).sort().join("|") === "Jogos|Perfil 1|Trabalho", "perfis de fábrica no disco: " + (await list("Profiles")));
check((await list("Profiles/Perfil 1")).length === 4, "Perfil 1 com profile.json e 3 .hex: " + (await list("Profiles/Perfil 1")));
check((await list("LiveModeGallery")).length === 6, "galeria já vem com os exemplos: " + (await list("LiveModeGallery")));
check(await until(async () => (await session())?.tab === "Perfil 1"), "state.json criado no primeiro lançamento");
check((await writes()).length === 0 && !(await world()).playing, "abrir o app não manda nada ao teclado");

// ---- perfil de jogo ----
await newProfile(); await rename("Perfil 4", "Valorant");
check((await activeTab()) === "Valorant" && !!(await saved("Valorant")) && !(await saved("Perfil 4")), "perfil novo renomeado: " + (await list("Profiles")));
await paint(5); // azul no teclado todo
const centro = async (k) => { const r = await key(k).boundingBox(); return [r.x + r.width / 2, r.y + r.height / 2]; };
await page.mouse.move(...(await centro("W"))); await page.mouse.down();
for (const k of ["S", "A", "S", "D"]) await page.mouse.move(...(await centro(k)), { steps: 8 });
await page.mouse.up(); await wait();
check((await sel()) === "A D S W" && (await text("colorLbl")) === "4 teclas", "arrasto seleciona WASD: " + (await sel()));
await paint(0); await page.keyboard.press("Escape"); await wait();
await key("Caps").click(); await click("actionsToggle");
await page.fill("#actQ", "mod.LCtrl"); await page.locator('#actList button[data-act="mod.LCtrl"]').click(); await wait();
await click("actionsToggle"); await page.keyboard.press("Escape"); await wait();
check((await keyText("Caps")) === "LCtrl" && (await dirty()), "Caps mostra LCtrl e o perfil está sujo: " + (await keyText("Caps")));
check((await saved("Valorant")).led.color === "#34c759" && (await writes()).length === 0, "nada salvo nem enviado ainda");

// testa sem salvar
let msg = await aplicar();
check(msg.includes("Aplicado ao teclado"), "testa com Aplicar: " + msg);
check((await writes()).join() === "1032,1032,1032", "o teclado recebeu 3 pacotes: " + (await writes()));
check((await corEm("export/4-Valorant", "W")) === led("#ff3b30", 3) && (await corEm("export/4-Valorant", "Q")) === led("#0a84ff", 3), "pacote de cor: W vermelho e Q azul");
check((await teclaEm("export/4-Valorant", "Caps")) === "6,0,0,224", "pacote de teclas: Caps faz LCtrl: " + (await teclaEm("export/4-Valorant", "Caps")));
check((await dirty()) && (await saved("Valorant")).led.color === "#34c759" && !(await iguais("export/4-Valorant", "Profiles/Valorant")), "testar não salva: o disco continua o antigo");
// gostou: salva
await salvar();
check(!(await dirty()) && (await saved("Valorant")).led.keys.D === "#ff3b30" && (await saved("Valorant")).keyMap.Caps === "mod.LCtrl", "salvo no profile.json");
check(await iguais("export/4-Valorant", "Profiles/Valorant"), "o .hex salvo é o mesmo que o teclado testou");
check((await writes()).length === 3, "Salvar não grava a flash");

// ---- perfil de trabalho: testa um efeito, não gosta, descarta ----
await openTab("Trabalho");
await page.selectOption("#ledMode", "breath"); await page.fill("#spd", "4"); await page.fill("#bri", "2"); await wait();
check(await page.evaluate(() => document.getElementById("swatches").style.pointerEvents === "none"), "efeito nativo desativa a cor");
await ctl({ advance: 6 });
msg = await aplicar();
let e = await efeitoEm("export/3-Trabalho");
check((await writes()).length === 6 && e.modo === 0 && e.id === 2 && e.vel === 4 && e.bri === 2, "teclado recebeu respiração vel 4 brilho 2: " + JSON.stringify(e) + " " + msg);
await click("reset");
check(!(await dirty()) && (await page.inputValue("#ledMode")) === "static" && (await saved("Trabalho")).led.mode === "static", "Redefinir descarta o efeito");
check((await writes()).length === 6, "Redefinir não manda nada ao teclado");
// remap apertando a tecla, brilho baixo, e agora fica
await key("Caps").click(); await page.keyboard.press("Backspace"); await page.keyboard.press("Escape"); await page.fill("#bri", "2"); await wait();
check((await keyText("Caps")) === "Backspace", "Caps virou Backspace na tela: " + (await keyText("Caps")));
await ctl({ advance: 6 });
msg = await aplicar("applySave");
check(msg.startsWith("Salvo.") && msg.includes("Aplicado") && !(await dirty()), "Aplicar e salvar: " + msg);
check((await saved("Trabalho")).keyMap.Caps === "key.Backspace" && (await iguais("export/3-Trabalho", "Profiles/Trabalho")), "disco igual ao que foi ao teclado");
check((await corEm("export/3-Trabalho", "Q")) === led("#ffffff", 2) && (await writes()).length === 9, "branco no brilho 2");

// ---- edição de vídeo: J K L verdes, play/volume arrastados; esquece de salvar ----
await newProfile(); await rename("Perfil 5", "Edição de vídeo");
await paint(6);
await key("J").click(); await key("K").click({ modifiers: ["Control"] }); await key("L").click({ modifiers: ["Control"] }); await wait();
check((await sel()) === "J K L", "Ctrl+clique soma teclas: " + (await sel()));
await paint(3); await page.keyboard.press("Escape"); await wait();
await click("actionsToggle");
await page.fill("#actQ", "media."); await wait();
await page.dragAndDrop('#actList button[data-act="media.play-pause"]', '#kb .key[data-k="Space"]');
await page.dragAndDrop('#actList button[data-act="media.volume-up"]', '#kb .key[data-k="]"]');
await wait(); await click("actionsToggle");
check((await keyText("Space")) === "Play" && (await keyText("]")) === "Vol +", "ações arrastadas aparecem: " + (await keyText("Space")) + " / " + (await keyText("]")));
await openTab("Valorant");
check((await modal())?.includes("Edição de vídeo"), "sair sem salvar pergunta: " + (await modal()));
await answer("Salvar");
check((await activeTab()) === "Valorant" && !(await modal()), "Salvar troca de aba");
const v = await saved("Edição de vídeo");
check(v?.keyMap.Space === "media.play-pause" && v?.keyMap["]"] === "media.volume-up" && v?.led.keys.K === "#34c759", "salvou o de vídeo: " + JSON.stringify(v?.keyMap));
check((await writes()).length === 9, "salvar pelo modal não grava a flash");
await openTab("Edição de vídeo"); await ctl({ advance: 6 });
msg = await aplicar();
const dv = "export/5-Edi__o_de_v_deo";
check((await writes()).length === 12 && (await iguais(dv, "Profiles/Edição de vídeo")), "vídeo no teclado igual ao salvo: " + msg);
check((await teclaEm(dv, "Space")) === "4,0,0,205" && (await teclaEm(dv, "]")) === "4,0,0,233" && (await corEm(dv, "J")) === led("#34c759", 3), "pacotes do vídeo: play, volume e J verde");

// ---- mexe no de jogo só para ver, e descarta pelo modal ----
await openTab("Valorant");
await page.selectOption("#ledMode", "wave"); await wait();
await openTab("Perfil 1"); await answer("Descartar");
await openTab("Valorant");
check((await page.inputValue("#ledMode")) === "static" && !(await dirty()) && (await saved("Valorant")).led.mode === "static", "descartado de verdade");

// ---- fecha e abre no dia seguinte: tudo igual ----
const fotos = {};
for (const n of ["Perfil 1", "Jogos", "Trabalho", "Valorant", "Edição de vídeo"]) { await openTab(n); fotos[n] = await foto(); }
await openTab("Trabalho");
await until(async () => (await session())?.tab === "Trabalho");
const antesDisco = await disco();
await reopen();
check((await tabs()).join("|") === "Perfil 1|Jogos|Trabalho|Valorant|Edição de vídeo|+ Perfil|Live mode" && (await activeTab()) === "Trabalho", "abas e aba ativa voltam: " + (await tabs()));
for (const n of Object.keys(fotos)) { await openTab(n); check((await foto()) === fotos[n], `${n}: a tela volta idêntica`); }
check((await disco()) === antesDisco, "reabrir não reescreve os perfis nem a galeria");
check((await writes()).length === 12, "reabrir não manda nada ao teclado");
await openTab("Valorant"); await saveScreenshot(await page.screenshot(), "jornada-1-valorant.png");
