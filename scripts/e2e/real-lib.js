// Biblioteca dos cenários E2E reais (scripts/e2e.sh concatena este arquivo antes de cada cenário).
// Cada cenário começa com `await fresh()` e usa check(); o runner chama finish() no final.
const BASE = "__URL__";
const page = await browser.getPage("__PAGE__");
await page.setViewportSize({ width: 1280, height: 800 });
await page.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
const pageErrors = [];
page.removeAllListeners?.("pageerror");
page.on("pageerror", (e) => pageErrors.push(e.message));

// O texto do .k5live mora na aba Arquivo do inspetor: quem escreve nele precisa que ela esteja aberta (como o usuário faria), e depois
// a aba volta para Editar. Clicar no campo (foco) deixa a aba Arquivo aberta, senão o foco se perderia.
{
  const fill = page.fill.bind(page), click = page.click.bind(page);
  page.fill = async (sel, ...a) => {
    if (sel !== "#liveText") return fill(sel, ...a);
    const ja = await page.locator("#liveText").isVisible();
    if (!ja) await click('[data-insp="file"]');
    try { return await fill(sel, ...a); } finally { if (!ja) await click('[data-insp="edit"]'); }
  };
  page.click = async (sel, ...a) => { if (sel === "#liveText" && !(await page.locator("#liveText").isVisible())) await click('[data-insp="file"]'); return click(sel, ...a); };
}

let failures = 0;
const check = (ok, msg) => { if (!ok) { console.error("FALHA: " + msg); failures++; } };
const wait = (ms = 200) => page.waitForTimeout(ms);
const finish = async () => {
  check(pageErrors.length === 0, "erros na página: " + pageErrors.join(" | "));
  if (failures) throw new Error(failures + " verificações falharam");
};

// ---- mundo falso (Go) ----
const post = (path, body) => page.evaluate(([p, b]) => fetch(p, { method: "POST", body: b }).then(() => {}), [path, body ? JSON.stringify(body) : ""]);
const ctl = (c) => post("/__ctl", c);                 // {usb, usbMs, delay:{Metodo:ms}, fail:{Metodo:"erro"}, advance}
const world = () => page.evaluate(() => fetch("/__world").then((r) => r.json()));
const fsUrl = (p) => "/__fs?p=" + encodeURIComponent(p);
const readFile_ = (p) => page.evaluate((u) => fetch(u).then((r) => (r.ok ? r.text() : null)), fsUrl(p));
const writeFile_ = (p, t) => page.evaluate(([u, t]) => fetch(u, { method: "PUT", body: t }).then(() => {}), [fsUrl(p), t]);
const list = async (dir) => JSON.parse((await readFile_(dir)) || "[]");
const saved = async (name) => JSON.parse((await readFile_(`Profiles/${name}/profile.json`)) || "null");
const session = async () => JSON.parse((await readFile_("state.json")) || "null")?.session;

// ---- abrir e fechar ----
const load = async () => { await page.goto(BASE); await page.waitForSelector("#kb .key", { timeout: 8000 }); await wait(250); };
const fresh = async () => { await page.goto(BASE + "__stub.js"); await page.evaluate(() => localStorage.removeItem("k500gui.live.layout")); await post("/__reset"); await load(); };   // layout do Live (cartões abertos) volta ao padrão
const reopen = async () => { await wait(300); await post("/__reopen"); await load(); };   // fecha e abre o app

// ---- tela ----
const reEsc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const tab = (name) => page.locator("#tabs .tab", { hasText: new RegExp("^" + reEsc(name) + "×?$") });
const tabs = () => page.evaluate(() => [...document.querySelectorAll("#tabs .tab")].map((t) => t.textContent.replace("×", "")));
const activeTab = () => page.evaluate(() => [...document.querySelectorAll("#tabs .tab")].find((t) => t.className.includes("font-semibold"))?.textContent.replace("×", ""));
const openTab = async (name) => { await tab(name).click(); await wait(); };
const newProfile = async () => { await page.locator("#tabs .tab", { hasText: "+ Perfil" }).click(); await wait(300); };
const rename = async (name, to) => { await page.evaluate((v) => { window.prompt = () => v; }, to); await tab(name).dblclick(); await wait(300); };   // prompt() nativo trava o dev-browser
const key = (id) => page.locator(`#kb .key[data-k="${id.replace(/(["\\])/g, "\\$1")}"]`);
const keyText = async (id) => (await key(id).innerText()).trim();
const paint = async (n) => { await page.locator("#swatches .sw").nth(n).click(); await wait(80); };
const size = async (s) => { await page.locator("#sizeSeg button", { hasText: s }).click(); await wait(); };
const click = async (id, ms = 300) => { await page.click("#" + id); await wait(ms); };
const text = (id) => page.evaluate((i) => document.getElementById(i).textContent.trim(), id);
const toast = () => text("toast");
const dirty = async () => (await text("dirty")) !== "";
const modal = () => page.evaluate(() => (document.getElementById("permModal").classList.contains("flex") ? document.getElementById("permTitle").textContent : null));
const answer = async (label) => { await page.locator("#permBtns button", { hasText: new RegExp("^" + reEsc(label) + "$") }).click(); await wait(350); };

// ---- live mode ----
// Inspetor em acordeão: só um cartão fica aberto; abre o cartão antes de usar os controles dele.
const openCard = async (id) => { if (await page.locator("#" + id).evaluate((e) => e.hasAttribute("data-folded"))) await page.locator("#" + id + " > :first-child [data-caret]").click(); await wait(150); };
const liveTab = async () => { await page.click("#liveTab"); await wait(500); };
const liveField = () => page.inputValue("#liveText");
const setLive = async (t) => { await page.fill("#liveText", t); await wait(500); };
const gallery = () => page.evaluate(() => [...document.querySelectorAll("#liveGallery [data-file]")].map((b) => b.dataset.file));
const card = async (file) => { await page.locator(`#liveGallery [data-file="${file}"]`).click(); await wait(300); };
const animation = (name, code, extra = {}) => JSON.stringify({ format: "k500gui-livemode", version: 1, name, fps: 30, duration: 2, layers: [{ type: "formula", name: "c", code }], ...extra });
const litKeys = () => page.evaluate(() => [...document.querySelectorAll("#liveKb [data-k]")].filter((e) => { const g = e.style.getPropertyValue("--glow"); return g && g !== "transparent"; }).length);
