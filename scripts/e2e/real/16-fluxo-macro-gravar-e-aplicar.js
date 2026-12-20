// Macro de ponta a ponta: gravar teclas no editor, salvar, vincular a uma tecla e aplicar. O que importa é o que
// CHEGA ao teclado: 4 pacotes (macros, KEY_MAP, cor, efeito), a macro no slot do índice e o vínculo `10 00 01 NN`.
await fresh();
await click("newMacro");   // criar já abre o editor
await page.locator("#mmRec").click(); await wait(300);
check(await page.locator("#macroModal").isVisible(), "o editor abriu");
// grava A (apertar 80 ms), depois B; o Esc é gravado como tecla e não fecha o editor
await page.keyboard.down("KeyA"); await wait(80); await page.keyboard.up("KeyA"); await wait(120);
await page.keyboard.down("KeyB"); await wait(60); await page.keyboard.up("KeyB"); await wait(100);
await page.keyboard.press("Escape"); await wait(100);
check(await page.locator("#macroModal").isVisible(), "Esc não fecha o editor durante a gravação");
await page.click("#mmRec"); await wait(300);
const passos = await page.evaluate(() => [...document.querySelectorAll("#mmSteps [data-i]")].map((r) => r.children[1].textContent));
check(passos.join(",") === "A ↓,A ↑,B ↓,B ↑,Esc ↓,Esc ↑", "passos gravados: " + passos);
const waits = await page.evaluate(() => [...document.querySelectorAll("#mmSteps [data-wait]")].map((i) => +i.value));
check(waits[0] >= 60 && waits[0] < 400 && waits[2] >= 40 && waits[2] < 400, "esperas reais entre os eventos: " + waits);
await page.fill("#mmName", "Meu combo"); await page.fill("#mmCycles", "2"); await wait(300);
check(!(await page.locator("#mmSave").isDisabled()), "pode salvar: " + (await text("mmError")));
check((await text("mmInfo")).includes("de 124 bytes"), "mostra o tamanho: " + (await text("mmInfo")));
await saveScreenshot(await page.screenshot(), "macro-editor.png");
await page.click("#mmSave"); await wait(500);
check(!(await page.locator("#macroModal").isVisible()), "o editor fechou ao salvar");
const m = (await session()).macros;
check(m.length === 4 && m[3].name === "Meu combo" && m[3].cycles === 2 && m[3].steps.length === 6, "a macro foi para o disco: " + JSON.stringify(m[3]));
await reopen();
check((await session()).macros[3].steps.length === 6, "a macro volta ao reabrir");

// vincula à tecla E pelo popover e aplica
await key("E").click(); await wait(200);
await page.selectOption("#bindSel", { label: "Macro: Meu combo" }); await wait(200);
check((await text("macroList")).includes("Meu combo"), "lista mostra a macro");
await click("apply", 1000);
const w = await world();
check(w.writes?.length === 4 && (await toast()).includes("Aplicado"), "4 pacotes: " + w.writes?.length + " / " + (await toast()));
const hex = w.data || [];
check(hex[0]?.startsWith("0605dc0040000000"), "o 1º pacote é o de macros: " + hex[0]?.slice(0, 16));
const slot = (hex[0] || "").slice((8 + 3 * 128) * 2, (8 + 4 * 128) * 2);
check(slot.startsWith("0002"), "slot 3 com modo 00 e 2 ciclos: " + slot.slice(0, 8));
// decodifica os eventos do slot: [b0][HID], com bloco de atraso `00 03 HH LL` opcional depois
const b = (slot.match(/../g) || []).map((h) => parseInt(h, 16));
const ev = [];
for (let i = 2; i < b.length && !(b[i] === 0 && b[i + 1] === 0);) { ev.push((b[i] & 0x80 ? "↑" : "↓") + b[i + 1].toString(16).padStart(2, "0")); i += 2; if (b[i] === 0 && b[i + 1] === 3) i += 4; }
check(ev.join(",") === "↓04,↑04,↓05,↑05,↓29,↑29", "eventos no slot 3 (A, B, Esc): " + ev);
check(hex[1]?.startsWith("0604d40040"), "o 2º pacote é o KEY_MAP (depois da macro): " + hex[1]?.slice(0, 10));
check(hex[1]?.includes("10000103"), "KEY_MAP tem o registro 10 00 01 03: tecla E -> slot 3");
check(hex[2]?.startsWith("0609bc0040") && hex[3]?.startsWith("0603b6"), "depois vêm a cor e o efeito");
