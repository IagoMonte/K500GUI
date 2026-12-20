// E2E do tema: o app é sempre escuro (visual.md §2), qualquer que seja a preferência do sistema.
const URL = "__URL__";
const DARK = { win: "rgb(23, 25, 29)", panel: "rgb(30, 33, 38)", accent: "rgb(255, 255, 255)" };
const page = await browser.getPage("e2e-tema");
let failed = 0;
for (const scheme of ["light", "dark", "no-preference"]) {
  await page.emulateMedia({ colorScheme: scheme });
  await page.goto(URL);
  await page.waitForSelector("#kb .key");
  const got = await page.evaluate(() => {
    const cs = (el, p) => getComputedStyle(el)[p];
    return {
      win: cs(document.body, "backgroundColor"),
      panel: cs(document.querySelector("aside"), "backgroundColor"),
      accent: cs(document.getElementById("applySave"), "backgroundColor"),
      scheme: cs(document.documentElement, "colorScheme"),
    };
  });
  for (const k of Object.keys(DARK)) {
    if (got[k] !== DARK[k]) { console.error(`FALHA e2e tema (${scheme}): ${k} = ${got[k]}, esperado ${DARK[k]}`); failed++; }
  }
  if (got.scheme !== "dark") { console.error(`FALHA e2e tema (${scheme}): color-scheme = ${got.scheme}`); failed++; }
}
if (failed) throw new Error(failed + " asserções falharam");
console.log("e2e tema ok");
