# K500GUI

## O problema
O teclado K500-B61 (60%, USB `258a:0049`) tem luz por tecla, remapeamento, macros e dezenas de efeitos, mas tudo isso se configura por um programa do fabricante que só roda no Windows. No Linux o teclado funcionava só como teclado comum.

## O que foi construído
Um app de desktop para Linux que faz o que o programa original faz, falando direto com o teclado por USB:

- **Perfis**: várias abas de perfil, cada uma com remapeamento de teclas, cor por tecla, modo de LED, brilho e velocidade.
- **Macros**: editor com passos de apertar e soltar, esperas em milissegundos, ciclos, gravação pelo próprio teclado e mouse, até 8 macros vinculadas a teclas.
- **Live mode**: animações de luz tocadas ao vivo no teclado, descritas em arquivos `.k5live` (camadas de fórmula em JavaScript ou quadros-chave), com preview, timeline e galeria. Um serviço pequeno em C na bandeja do sistema continua tocando com o app fechado.
- **Segurança de gravação**: o app valida todos os pacotes antes de enviar, grava tudo ou nada e respeita um intervalo mínimo entre gravações, porque o perfil vai para a memória flash do teclado.

## Como rodar
Só Linux. Pré-requisitos: Go, Node.js, a CLI do Wails v2, `gcc`, `make` e o WebKitGTK 4.1.

```
scripts/build.sh          # libusb estática + serviço de live + app Wails
build/bin/K500GUI
```

Se o sistema negar acesso ao USB, o app abre um aviso e oferece, por escolha sua, uma elevação só dessa vez ou uma regra `udev` permanente. Nada é alterado sem o seu consentimento.

Testes: `go test ./...`, `cd frontend && npm test` e `scripts/unit-dom.sh`. Os cenários E2E (`scripts/e2e.sh`) rodam a UI real contra um teclado falso.

## Limites conhecidos
- Validado em um único teclado, no layout 60%.
- Não é possível ler a configuração de volta do teclado; o app guarda a própria cópia em `~/.config/k500gui/`.
- Funções do teclado que não foram decifradas ficam bloqueadas em vez de adivinhadas.

## Próximos passos
Publicar o primeiro release versionado por tag. O CI/CD (testes unitários e build a cada push, binário Linux em Releases por tag) já está configurado em `.github/workflows/`.

## Licença
GPL-3.0. A libusb, embutida de forma estática, é LGPL-2.1; os avisos estão em `THIRD_PARTY_NOTICES.md`.
