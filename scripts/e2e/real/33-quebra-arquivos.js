// Arquivos mexidos à mão e navegação por teclado: o app tem de abrir, avisar e não destruir nada.
const aberto = async () => (await page.locator("#kb .key").count()) > 50;

// A) state.json torto de várias formas: abre, guarda cópia e os perfis ficam intactos
for (const torto of ["null", "[]", '{"version":1,"session":{"order":"x"}}', '{"version":1,"session":{"draft":{"name":"../../x"}}}', '{"version":99}']) {
  await fresh();
  const antes = await readFile_("Profiles/Jogos/profile.json");
  await writeFile_("state.json", torto);
  await reopen();
  check((await aberto()) && (await readFile_("Profiles/Jogos/profile.json")) === antes, "A: " + torto);
  check((await list(".")).some((n) => n.startsWith("state.json.invalido")), "A: sem cópia do arquivo recusado " + torto + " -> " + (await list(".")));
}

// B) pastas copiadas com nomes estranhos viram perfis distintos, e apagar uma não leva as outras
await fresh();
const jogos = await readFile_("Profiles/Jogos/profile.json");
for (const n of ["Jogos (1)", "Jogos _1", "jogos", "___", "x".repeat(70)]) await writeFile_(`Profiles/${n}/profile.json`, jogos);
await reopen();
const nomes = (await tabs()).filter((n) => n !== "+ Perfil" && n !== "Live mode");
check(new Set(nomes).size === nomes.length && nomes.length === 8, "B: oito abas distintas: " + nomes);
await reopen();
check(String(await tabs()).includes("jogos") && (await list("Profiles")).length === 8, "B: segunda abertura estável: " + (await list("Profiles")));
await openTab("jogos"); await page.locator("#tabs [data-del]").click(); await answer("Apagar");
check(!!(await saved("Jogos")) && (await list("Profiles")).length === 7, "B: apagou só a 'jogos'");

// C) teclado: com a pergunta aberta, Enter cancela, Ctrl+Z e remap não passam por baixo
await fresh();
await key("Q").click();
await page.locator("#tabs [data-del]").click(); await wait();
await page.keyboard.press("KeyE"); await page.keyboard.press("Enter"); await wait();
check((await modal()) === null && (await keyText("Q")) === "Q" && (await list("Profiles")).length === 3, "C: Enter cancela e nada muda");

// D) modal de permissão respondido pelo teclado (Escape): o Aplicar termina e a janela volta a responder
await fresh();
await ctl({ usb: "permission" });
await click("apply", 700);
await page.keyboard.press("Escape"); await wait(500);
await openTab("Trabalho");
check((await modal()) === null && (await activeTab()) === "Trabalho", "D: janela destravada: " + (await toast()));

// E) renomear com o Go lento e fechar logo depois não perde o rascunho
await fresh();
await paint(5);
await ctl({ delay: { RenameProfile: 600 } });
// o prompt() é trocado na página: o helper rename() (diálogo do navegador) trava o dblclick no dev-browser
await page.evaluate(() => { window.prompt = () => "Novo nome"; });
await tab("Perfil 1").dblclick(); await wait(1200);
await ctl({ delay: {} });
await reopen();
check((await tabs()).includes("Novo nome") && (await session()).draft?.name === "Novo nome", "E: rascunho acompanha o nome: " + (await tabs()));
