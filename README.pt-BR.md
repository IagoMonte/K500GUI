# K500GUI

**Configure o teclado K500-B61 no Linux.**
Remapeie teclas, grave macros, pinte a iluminação tecla a tecla e toque animações ao vivo, tudo o que o software do fabricante só fazia no Windows.

[English](README.md) · Licença: GPL-3.0 · Go · Wails v2 · JavaScript · libusb

![Editor de perfil do K500GUI](im-hub/shots/01-teclado.png)

## Por que existe

O K500-B61 (USB `258a:0049`) tem RGB por tecla, remapeamento, macros e dezenas de efeitos de luz, mas tudo isso é configurado por um programa exclusivo de Windows. No Linux ele era só um teclado. O K500GUI fala com ele direto por USB e traz esses recursos para o Linux, além de alguns que o original nunca teve.

## O que você tem

### Perfis e remapeamento
Várias abas de perfil, cada uma com seu mapa de teclas, cor por tecla, modo de LED, brilho e velocidade. Clique numa tecla para mudar o que ela faz ou a cor; Shift ou Ctrl + clique seleciona várias. Layouts de 60%, 65%, 70% e 100%.

| Tecla selecionada | 128 ações para atribuir |
|---|---|
| ![Popover da tecla](im-hub/shots/02-tecla-popover.png) | ![Painel de funções](im-hub/shots/05-funcoes.png) |

### Macros
Editor com passos de pressionar e soltar, esperas em milissegundos, ciclos e gravação pelo teclado e mouse. Até 8 macros ligadas a teclas, com o limite de 124 bytes visível durante a edição.

![Editor de macro](im-hub/shots/03-editor-macro.png)

### Iluminação
Os modos de LED do próprio teclado (onda de arco-íris, respiração, teclas reativas e outros) com brilho e velocidade, ou uma cor para cada tecla.

![Modo de LED](im-hub/shots/07-efeito-led.png)

### Live mode
Animações de luz tocadas ao vivo no teclado, descritas em arquivos `.k5live`: camadas de fórmula em JavaScript ou quadros-chave, misturadas com `over`, `add` ou `max`. Tem preview, timeline de camadas, ferramenta de gradiente, galeria de exemplos e visão do arquivo editável. Um pequeno serviço em C na bandeja do sistema mantém a animação depois que você fecha o app.

| Camadas e timeline | A animação é um arquivo |
|---|---|
| ![Camadas do Live mode](im-hub/shots/08-live-camadas.png) | ![Arquivo do Live mode](im-hub/shots/09-live-arquivo.png) |

## Seguro por projeto

Um perfil é gravado na memória flash do teclado, então o app tem cuidado:

- todo pacote é validado antes de ser enviado;
- a escrita é tudo ou nada, com intervalo mínimo entre gravações;
- funções que não foram decifradas ficam bloqueadas em vez de adivinhadas;
- se o sistema negar acesso ao USB, o app pergunta antes e oferece elevação única ou uma regra `udev` permanente. Nada muda sem o seu consentimento.

A configuração do teclado não pode ser lida de volta, então o app guarda a própria cópia em `~/.config/k500gui/`.

## Instalar

Baixe o `.tar.gz` do último [release](https://github.com/IagoMonte/K500GUI/releases) (com o `.sha256`), extraia e execute `K500GUI`. Deixe o `k500live` ao lado dele para o Live mode na bandeja. Precisa do WebKitGTK 4.1 instalado.

## Compilar do código

Só Linux. Requisitos: Go, Node.js, a CLI do Wails v2, `gcc`, `make`, WebKitGTK 4.1 e `libsystemd`.

```
scripts/build.sh          # libusb estática + serviço live + app Wails
build/bin/K500GUI
```

## Testes

```
go test -tags webkit2_41 ./...
cd frontend && npm test
scripts/unit-dom.sh
```

O CI roda os testes unitários e o build a cada push e pull request. Os cenários E2E (`scripts/e2e.sh`) dirigem a UI real contra um teclado falso e rodam localmente. Uma tag `vX.Y.Z` publica o binário Linux em Releases.

## Como é feito

App Wails v2: backend em Go que cuida do USB e frontend em JavaScript puro compilado pelo Vite com Tailwind v4. O frontend nunca toca o USB; ele só chama métodos Go. A libusb é ligada de forma estática. Mais em [`im-hub/docs/arquitetura.md`](im-hub/docs/arquitetura.md).

## Limites conhecidos

- Validado em um único teclado, no layout 60%.
- As fórmulas do Live mode rodam dentro do app: só abra arquivos `.k5live` de quem você confia.

## Licença

GPL-3.0, veja [LICENSE](LICENSE). A libusb, embutida de forma estática, é LGPL-2.1; os avisos estão em [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
