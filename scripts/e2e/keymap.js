// Roda no dev-browser contra o app com os dados REAIS do Go (base Full: RShift/Menu/RCtrl/RAlt são setas).
// __URL__ é trocado por scripts/keymap-e2e.sh. Sai com erro se qualquer verificação falhar.
const URL = "__URL__";
const page = await browser.getPage("e2e-keymap");
page.on("pageerror", (e) => { throw new Error("erro na página: " + e.message); });
await page.setViewportSize({ width: 1100, height: 900 });
await page.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
await page.goto(URL);
await page.waitForSelector("#kb .key");

const ok = (cond, msg) => { if (!cond) throw new Error("FALHOU: " + msg); console.log("ok  " + msg); };
const key = (id) => page.locator(`#kb .key[data-k="${CSS_ESC(id)}"]`);
const CSS_ESC = (s) => s.replace(/(["\\])/g, "\\$1");
const text = async (id) => (await key(id).innerText()).trim();
const modified = async (id) => (await key(id).getAttribute("data-mod")) === "1";
const toastText = async () => (await page.locator("#toast").innerText()).trim();
const shot = async (name) => saveScreenshot(await page.screenshot(), `keymap-${name}.png`);

// 1. A base Full já modifica as 4 teclas do lado direito; as demais não.
for (const [id, label] of [["RShift", "↑"], ["Menu", "↓"], ["RCtrl", "→"], ["RAlt", "←"]]) {
  ok((await modified(id)) && (await text(id)) === label, `${id} aparece como modificada com ${label}`);
}
ok(!(await modified("Q")) && (await text("Q")) === "Q", "Q não é modificada");
ok((await page.locator("#save").isDisabled()), "Salvar desativado sem mudança");
await shot("1-base-full");

// 2. Remap pelo teclado: selecionar W e apertar Q.
await key("W").click();
await page.keyboard.press("KeyQ");
ok((await modified("W")) && (await text("W")) === "Q", "W virou Q ao apertar Q");
ok(!(await page.locator("#save").isDisabled()), "Salvar habilitado depois do remap");
await shot("2-w-virou-q");

// 3. Shift+clique (selecionar várias) NÃO remapeia a tecla selecionada.
await page.keyboard.press("Escape");
await key("A").click();
await key("S").click({ modifiers: ["Shift"] });
ok(!(await modified("A")) && !(await modified("S")), "Shift+clique só seleciona, não remapeia");
await page.keyboard.press("Escape");

// 4. Painel de ações: arrastar "Mudo" até a tecla 1.
await page.locator("#actionsToggle").click();
await page.waitForSelector('#actList [data-act="media.mute"]');
await page.locator('#actList [data-act="media.mute"]').dragTo(key("1"));
ok((await modified("1")) && (await text("1")) === "Mudo", "arrastar Mudo até a tecla 1 funciona");
await shot("3-painel-e-arrastar");

// 5. Clique com tecla selecionada + aviso em ação que afeta o teclado todo.
await key("Z").click();
await page.locator('#actList [data-act="sys.reset"]').click();
ok((await text("Z")) === "RESET", "clicar em RESET com Z selecionada atribui");
ok((await toastText()).includes("afeta o teclado todo"), "RESET mostra o aviso");

// 6. Restaurar padrão pelo popover.
await page.keyboard.press("Escape");
await key("W").click();
const sel = page.locator("#bindSel");
await sel.selectOption({ index: 1 });
ok(!(await modified("W")) && (await text("W")) === "W", "Restaurar padrão devolve o W");

// 7. Macros: as opções existem e, com passos, podem ser escolhidas (macro vazia fica desativada).
const macroOpts = page.locator("#bindSel optgroup option");
ok((await macroOpts.count()) > 0, "o popover lista as macros");
for (let i = 0; i < (await macroOpts.count()); i++) ok(!(await macroOpts.nth(i).isDisabled()), `macro ${i + 1} (com passos) habilitada no popover`);

// 8. Tecla sem célula (65%: RAlt) não é editável.
await page.keyboard.press("Escape");
await page.locator("#sizeSeg button", { hasText: "65%" }).click();
ok((await key("RAlt").getAttribute("data-fixed")) === "1", "RAlt sem célula no 65% está marcada como fixa");
await key("RAlt").click();
await page.locator('#actList [data-act="key.Q"]').click();
ok(!(await modified("RAlt")), "atribuir a tecla sem célula não muda nada");
ok((await toastText()).includes("não tem célula"), "e explica o motivo");
await shot("4-65-sem-celula");

// 9. Aplicar chama o Go e mostra onde os arquivos foram gerados.
await page.locator("#sizeSeg button", { hasText: "60%" }).click();
await page.locator("#apply").click();
await page.waitForTimeout(150);
ok((await toastText()).includes("Cópia dos arquivos em"), "Aplicar informa a pasta dos .hex");
// 10. Aplicar não salva: o rascunho continua marcado.
ok(!(await page.locator("#save").isDisabled()), "Aplicar não salva (testar sem mexer no salvo)");
console.log("e2e keymap ok");
