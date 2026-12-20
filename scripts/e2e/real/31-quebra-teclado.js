// Ataques ao que vai para o teclado (falso): remap entre layouts, boot quebrado, corrida com o live e falhas USB.
const escritas = async () => (await world()).writes?.length || 0;

// A) tecla que existe no layout mas não tem célula nele, remapeada em outro: não pode travar o Aplicar
await fresh();
const dados = await page.evaluate(() => window.go.main.App.KeyData());
const casos = [];
for (const [destino, teclas] of Object.entries(dados))
  for (const [id, info] of Object.entries(teclas)) {
    const origem = Object.keys(dados).find((s) => dados[s][id]?.editable);
    if (!info.editable && origem) casos.push({ id, origem, destino });
  }
console.log("sem célula num layout e editáveis em outro:", JSON.stringify(casos));
if (casos.length) {
  const { id, origem, destino } = casos[0];
  await size(origem); await key(id).click(); await page.keyboard.press("KeyA"); await page.keyboard.press("Escape");
  await size(destino); await click("apply", 900);
  check((await escritas()) === 3, `A: ${id} remapeado no ${origem} bloqueia o Aplicar no ${destino}: ${await toast()}`);
  await click("save", 600);
  const arquivos = await list("Profiles/Perfil 1");
  check(arquivos.includes("KEY_MAP.hex"), `A: salvar no ${destino} deixa o perfil sem .hex: ${await toast()}`);
}

// B) carregamento falhou (tela de exemplo): Aplicar não pode gravar o exemplo na flash do usuário
await fresh();
await ctl({ fail: { LoadSession: "disco ilegível" } });
await load();
await click("apply", 900);
check((await escritas()) === 0, `B: com o boot quebrado o perfil de EXEMPLO foi gravado no teclado: ${await toast()}`);

// C) Aplicar com um envio de live ainda em voo: o live não pode (re)começar por cima do perfil aplicado
await fresh(); await liveTab();
await ctl({ delay: { LiveSend: 1200 } });
await page.click("#liveSend"); await wait(150);
await openTab("Perfil 1"); await click("apply", 600);
const aplicou = await escritas();
await wait(1500);
check(!(aplicou === 3 && (await world()).playing), "C: o live começou a tocar depois do Aplicar (o Aplicar deve parar e não retomar)");

// D) falha no meio da gravação: avisa, não diz que aplicou e a nova tentativa grava os 3
await fresh();
await ctl({ usb: "partial" });
await click("apply", 900);
check((await toast()).includes("Não aplicado"), "D: gravação parcial avisada: " + (await toast()));
await ctl({ usb: "ok", advance: 6 });
await click("apply", 900);
check((await escritas()) === 4 && (await toast()).includes("Aplicado"), "D: nova tentativa grava os 3 pacotes: " + (await escritas()));

// E) sem teclado: nada gravado, tela e disco intactos e os botões voltam
await fresh();
await ctl({ usb: "nodevice" });
await paint(5); await click("applySave", 900);
check((await toast()).includes("Salvo") && (await toast()).includes("Não aplicado"), "E: diz que salvou e não aplicou: " + (await toast()));
check(!(await page.isDisabled("#apply")) && (await saved("Perfil 1")).led.color === "#0a84ff", "E: botões voltam e o disco tem a cor");

// F) "Aplicar e salvar" editando no meio: o que vai ao teclado tem de ser o que foi salvo
await fresh();
await paint(5);
await ctl({ delay: { SaveProfile: 800 } });
await page.click("#applySave"); await wait(100); await paint(3); await wait(1800);
await ctl({ delay: {} });
const disco = await readFile_("Profiles/Perfil 1/RGB_COLOR.hex"), teclado = await readFile_("export/1-Perfil_1/RGB_COLOR.hex");
check(!!disco && disco === teclado, "F: 'Aplicar e salvar' mandou ao teclado cores diferentes das salvas");
