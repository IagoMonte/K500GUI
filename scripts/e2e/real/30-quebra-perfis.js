// Ataques à persistência de perfis: edição com o Go ainda trabalhando, falhas no meio e reabertura.
const cor = async (nome) => (await saved(nome)).led.color;
const corSessao = async () => (await session()).draft?.led.color;

// A) editar enquanto o "Salvar" da pergunta de saída está em voo deixa um perfil sujo fora da tela
await fresh();
await paint(5);                                          // Perfil 1 sujo (azul)
await ctl({ delay: { SaveProfile: 900 } });
await tab("Trabalho").click(); await wait();
await answer("Salvar");
await paint(3); await wait(1200);                        // edição feita antes de a aba trocar (verde)
await ctl({ delay: {} });
check(!!(await modal()), "A: editado durante o salvamento, o app pergunta de novo antes de sair");
if (await modal()) await answer("Cancelar");
check((await activeTab()) === "Perfil 1" && (await dirty()), "A: fica no perfil com a edição posterior pendente");

// A2) mesmo caminho: com dois perfis sujos, a sessão só guarda um e o outro se perde ao fechar
await fresh();
await paint(5);
await ctl({ delay: { SaveProfile: 900 } });
await tab("Trabalho").click(); await wait();
await answer("Salvar");
await paint(3); await wait(1200);                        // Perfil 1 = verde, não salvo
await ctl({ delay: {} });
if (await modal()) await answer("Cancelar");             // continua no Perfil 1
await paint(1);                                          // Perfil 1 = laranja, não salvo
await reopen();
check((await activeTab()) === "Perfil 1" && (await dirty()), "A2: o rascunho voltou");
const laranja = await page.evaluate(() => document.querySelector('#kb .key[data-k="Q"]').style.getPropertyValue("--glow"));
check(laranja.startsWith("rgba(255,149,0"), "A2: a última edição sumiu ao reabrir: " + laranja);

// B) "+ Perfil" em voo: edição feita no meio fica num perfil que deixa de ser o aberto
await fresh();
await ctl({ delay: { SaveProfile: 900 } });
await newProfile();
await paint(3); await wait(1200);
await ctl({ delay: {} });
if (await modal()) await answer("Cancelar");             // o Perfil 1 foi editado: não sai dele
await paint(1);
await reopen();
check((await tabs()).includes("Perfil 4") && (await activeTab()) === "Perfil 1", "B: o novo existe e o rascunho é um só");
const quatro = await page.evaluate(() => document.querySelector('#kb .key[data-k="Q"]').style.getPropertyValue("--glow"));
check(quatro.startsWith("rgba(255,149,0"), "B: a edição feita durante o + Perfil sumiu ao reabrir: " + quatro);

// C) "Descartar" seguido de falha ao criar o perfil: a tela continua mostrando o que foi descartado
await fresh();
await paint(5);
await ctl({ fail: { SaveProfile: "disco cheio" } });
await newProfile(); await answer("Descartar");
const tela = await page.evaluate(() => document.querySelector('#kb .key[data-k="Q"]').style.getPropertyValue("--glow"));
check(tela.startsWith("rgba(255,59,48") && !(await dirty()), `C: tela não voltou ao salvo depois de Descartar (Q=${tela}, sujo=${await dirty()})`);
check((await corSessao()) === undefined, "C: a sessão ainda guarda o rascunho descartado: " + (await corSessao()));
await ctl({ fail: {} });

// D) excluir macro com falha ao regravar o perfil: ao reabrir, o vínculo aponta para OUTRA macro
await fresh();
await openTab("Jogos");
await ctl({ fail: { SaveProfile: "disco cheio" } });
await page.locator(".macro", { hasText: "Copiar + Colar" }).click(); await wait();
await page.locator('#macroDetail [data-act="del"]').click(); await wait(500);
await ctl({ fail: {} });
await reopen();
const j = await saved("Jogos"), macros = (await session()).macros.map((m) => m.name);
check(macros.length === 3 && macros[j.binds.F5] === "Copiar + Colar" && macros[j.binds.Q] === "Combo Q-W-E", `D: vínculos trocados: F5 -> ${macros[j.binds.F5]}, Q -> ${macros[j.binds.Q]}`);

// E) excluir todas as macros com a regravação falhando: ao reabrir o perfil some das abas
await fresh();
await openTab("Jogos");
await ctl({ fail: { SaveProfile: "disco cheio" } });
for (let i = 0; i < 3; i++) { await page.locator(".macro").first().click(); await wait(80); await page.locator('#macroDetail [data-act="del"]').click(); await wait(400); }
await ctl({ fail: {} });
await reopen();
check((await tabs()).includes("Jogos"), "E: o perfil Jogos sumiu das abas: " + (await tabs()) + " / " + (await toast()));
