// E2E do modal de permissão do USB: o Go emite "permission:ask"; a UI responde por AnswerPermission.
const URL = "__URL__";
const page = await browser.getPage("e2e-permission");
await page.setViewportSize({ width: 1024, height: 768 });
await page.goto(URL);
await page.waitForSelector("#kb .key");
let failed = 0;
const check = (ok, msg) => { if (!ok) { console.error("FALHA e2e permissão: " + msg); failed++; } };
const PROMPT = {
  title: "Permissão para acessar o teclado",
  message: "O sistema não deixa este usuário acessar o teclado USB.\n\nInstalar regra permanente: grava /etc/udev/rules.d/70-k500gui.rules (libera só o K500-B61 para o usuário da sessão) e pede a senha uma vez. Depois o app abre o teclado sem pedir senha.\n\nSó desta vez: pede a senha agora e roda um auxiliar elevado enquanto o app estiver aberto. Nada é gravado no sistema.",
  rule: '# K500GUI: acesso do usuário da sessão ao teclado K500-B61 (258a:0049)\nSUBSYSTEM=="usb", ENV{DEVTYPE}=="usb_device", ATTR{idVendor}=="258a", ATTR{idProduct}=="0049", TAG+="uaccess"\n',
  buttons: ["Instalar regra permanente", "Só desta vez", "Cancelar"],
};
const open = async () => {
  await page.evaluate((p) => { window.__answer = null; window.__cb["permission:ask"](p); }, PROMPT);
  await page.waitForSelector("#permModal.flex");
};
const answer = () => page.evaluate(() => window.__answer);
const hidden = () => page.evaluate(() => document.getElementById("permModal").classList.contains("hidden"));

await open();
await saveScreenshot(await page.screenshot(), "permission-modal.png");
check((await page.evaluate(() => document.activeElement.textContent)) === "Cancelar", "o foco inicial tem de ser Cancelar (Enter não pode alterar o sistema)");
check((await page.evaluate(() => document.querySelectorAll("#permBtns button").length)) === 3, "3 botões");
check((await page.evaluate(() => document.getElementById("permRule").textContent)).includes('TAG+="uaccess"'), "a regra exata aparece no modal");

await page.click("#permBtns >> text=Instalar regra permanente");
check((await answer()) === "Instalar regra permanente" && (await hidden()), "botão Instalar");

await open(); await page.click("#permBtns >> text=Só desta vez");
check((await answer()) === "Só desta vez" && (await hidden()), "botão Só desta vez");

await open(); await page.keyboard.press("Escape");
check((await answer()) === "Cancelar" && (await hidden()), "Esc cancela");

await open(); await page.mouse.click(5, 5);
check((await answer()) === "Cancelar" && (await hidden()), "clique fora cancela");

await open(); await page.keyboard.press("Enter");
check((await answer()) === "Cancelar", "Enter (foco em Cancelar) cancela");

// Remover regra: botão só existe com regra instalada; o clique chama o Go (que mostra o modal de aviso).
const btnHidden = () => page.evaluate(() => document.getElementById("removeRule").classList.contains("hidden"));
check(!(await btnHidden()), "com regra instalada o botão Remover regra deve aparecer");
await saveScreenshot(await page.screenshot(), "permission-remove-button.png");
await page.click("#removeRule");
await page.waitForFunction(() => window.__removed === 1);
await page.goto(URL + "?norule");
await page.waitForSelector("#kb .key");
await page.waitForTimeout(200);
check(await btnHidden(), "sem regra instalada o botão deve ficar escondido");

if (failed) throw new Error(failed + " asserções falharam");
console.log("e2e permissão ok");
