# Arquitetura

## Visão geral
Aplicação Wails v2: backend em Go, interface em JavaScript puro (sem TypeScript) compilada pelo Vite com Tailwind v4. O frontend não fala com o USB: ele só chama métodos Go expostos pelo Wails.

```
Frontend (JS)  ──Wails──▶  App (Go)  ──▶  internal/hardware  ──libusb──▶  teclado
     │                        │
     │                        └─▶ internal/livesvc ──socket Unix──▶ k500live (C, bandeja)
     └─ simulador de efeitos e Live mode (preview no navegador)
```

## Pacotes Go
| Pacote | Papel |
| --- | --- |
| `internal/profile` | modelo de dados: perfis, modos de LED, macros e estado da sessão |
| `internal/keyboard` | layouts 60/65/70/100%, mapa tecla → célula de LED |
| `internal/actions` | catálogo de ações que uma tecla pode ter |
| `internal/flashmap` | leitura e escrita dos pacotes de 1032 bytes (cor, mapa de teclas, efeito, macro) e as validações |
| `internal/pack` | monta os pacotes de perfil e o arquivo de quadros do Live mode |
| `internal/hardware` | única porta para o USB (`Link`), helper elevado por `pkexec`, regra `udev` |
| `internal/livesvc` | cliente do serviço de live |
| `native/k500live` | serviço em C (~1 MB de RAM): toca os quadros em loop e mostra o ícone na bandeja por D-Bus |

## Decisões
- **Tudo ou nada**: um perfil são 3 a 4 pacotes; o `Link` valida todos antes de enviar o primeiro e impõe 5 s entre gravações. Gravar em loop gastaria a flash do teclado.
- **O Go é a fonte da verdade do formato**: o frontend recebe layouts, ações e estado inicial dos bindings, e os testes de UI usam esses mesmos dados.
- **libusb embutida**: compilada de fonte, estática, com checksum fixado em `scripts/build-libusb.sh`. O binário não depende de libusb instalada.
- **Permissão é decisão do usuário**: sem acesso, o app explica e pede; nunca altera regras do sistema por conta própria.
- **Limitação explícita em vez de palpite**: perfil com ação que o app não entende é recusado ao carregar.
- **Live mode em dois estágios**: o JavaScript renderiza o `.k5live` em quadros; o Go aplica a gama e o mapa de células e grava o arquivo que o serviço em C toca.
- **Fórmulas em Web Worker**: o código das camadas de fórmula roda num worker, sem DOM, sem as funções do app e com tempo limite. A rede do worker não é bloqueada, então só abra fórmulas de quem você confia.

## Testes
- Go: `go test ./...` (inclui o serviço em C testado contra o binário real).
- Frontend: `npm test` (módulos puros) e `scripts/unit-dom.sh` (módulos da UI num Chromium com o DOM real).
- E2E: `scripts/e2e.sh` roda a UI real contra o Go real com um teclado falso; só local.
