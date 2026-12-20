// O que CHEGA ao teclado: os bytes têm de ser os dos .hex exportados, e o live tem de parar antes da flash
// (ele é o dono do USB enquanto toca: gravar por cima intercala os pacotes).

const hexOf = async (p) => ((await readFile_(p)) || "").replace(/\s/g, "");
const exported = async (dir) => Promise.all(["KEY_MAP", "RGB_COLOR", "RGB_EFFECT"].map((n) => hexOf(`export/${dir}/${n}.hex`)));
const folders = () => list("export");

await fresh();
await size("60%"); await key("Q").click(); await page.keyboard.press("KeyW"); await page.keyboard.press("Escape");
await paint(3);
await liveTab();
await setLive(animation("branco", "return [255,255,255];", { duration: 1 }));
await click("liveSend", 1500);
check((await world()).playing, "o live está tocando: " + (await text("liveSvc")));
await page.locator("#tabs .tab").first().click(); await wait(300);
await click("apply", 1000);

let w = await world();
check(w.log?.join(" ") === "live-send live-stop write write write", "ordem: " + w.log?.join(" "));
check(!w.playing, "o live não retoma sozinho");
const dirs = await folders();
check(dirs.length === 1, "uma pasta de export: " + dirs);
const files = await exported(dirs[0]);
check(files.every((f) => f.length === 2064), "três .hex de 1032 bytes: " + files.map((f) => f.length / 2));
check(w.data?.join() === files.join(), "o teclado recebeu exatamente os bytes exportados, na ordem KEY_MAP, RGB_COLOR, RGB_EFFECT");

// Recusa pelo intervalo da flash não pode parar o live à toa nem mandar nada.
await liveTab(); await click("liveSend", 1500);
await page.locator("#tabs .tab").first().click(); await wait(300);
await click("apply", 1000);
w = await world();
check(w.playing && w.writes.length === 3 && w.log.at(-1) === "live-send", "recusado cedo sem parar o live: " + w.log.join(" ") + " / " + (await toast()));
