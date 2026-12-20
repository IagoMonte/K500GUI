# K500GUI

**Configure the K500-B61 keyboard on Linux.**
Remap keys, record macros, paint per-key lighting and play live animations, everything the vendor software only did on Windows.

[Português](README.pt-BR.md) · License: GPL-3.0 · Go · Wails v2 · JavaScript · libusb

![K500GUI profile editor](im-hub/shots/01-teclado.png)

## Why this exists

The K500-B61 (USB `258a:0049`) has per-key RGB, remapping, macros and dozens of lighting effects, but all of it is configured by a Windows-only program. On Linux it was just a keyboard. K500GUI talks to it directly over USB and brings those features to Linux, plus a few that the original never had.

## What you get

### Profiles and key remapping
Several profile tabs, each with its own key map, per-key color, LED mode, brightness and speed. Click a key to change what it does or its color; Shift or Ctrl + click selects many. Layouts for 60%, 65%, 70% and 100% keyboards.

| Selected key | 128 actions to assign |
|---|---|
| ![Key popover](im-hub/shots/02-tecla-popover.png) | ![Functions panel](im-hub/shots/05-funcoes.png) |

### Macros
An editor with press and release steps, waits in milliseconds, cycles, and recording from the keyboard and mouse. Up to 8 macros bound to keys, with the 124-byte limit shown while you edit.

![Macro editor](im-hub/shots/03-editor-macro.png)

### Lighting
The keyboard's own LED modes (rainbow wave, breathing, reactive keys and more) with brightness and speed, or a color for each key.

![LED mode](im-hub/shots/07-efeito-led.png)

### Live mode
Lighting animations played live on the keyboard, described in `.k5live` files: JavaScript formula layers or keyframes, blended with `over`, `add` or `max`. It has a preview, a layer timeline, a gradient tool, a gallery of examples and an editable file view. A small C service in the system tray keeps the animation going after you close the app.

| Layers and timeline | The animation is a file |
|---|---|
| ![Live mode layers](im-hub/shots/08-live-camadas.png) | ![Live mode file](im-hub/shots/09-live-arquivo.png) |

## Safe by design

A profile is written to the keyboard's flash memory, so the app is careful with it:

- every packet is validated before it is sent;
- writes are all or nothing, with a minimum interval between them;
- functions that were not decoded are blocked instead of guessed;
- if the system denies USB access, the app asks first and offers a one-time elevation or a permanent `udev` rule. Nothing changes without your consent.

The keyboard's configuration cannot be read back, so the app keeps its own copy in `~/.config/k500gui/`.

## Install

Download the `.tar.gz` of the latest [release](https://github.com/IagoMonte/K500GUI/releases) (with its `.sha256`), extract it and run `K500GUI`. Keep `k500live` next to it for Live mode in the tray. It needs WebKitGTK 4.1 installed.

## Build from source

Linux only. Requirements: Go, Node.js, the Wails v2 CLI, `gcc`, `make`, WebKitGTK 4.1 and `libsystemd`.

```
scripts/build.sh          # static libusb + live service + Wails app
build/bin/K500GUI
```

## Tests

```
go test -tags webkit2_41 ./...
cd frontend && npm test
scripts/unit-dom.sh
```

CI runs the unit tests and the build on every push and pull request. The E2E scenarios (`scripts/e2e.sh`) drive the real UI against a fake keyboard and run locally. A tag `vX.Y.Z` publishes the Linux binary in Releases.

## How it is built

A Wails v2 app: a Go backend that owns the USB, and a plain JavaScript frontend built by Vite with Tailwind v4. The frontend never touches USB; it only calls Go methods. libusb is linked statically. More in [`im-hub/docs/arquitetura.en.md`](im-hub/docs/arquitetura.en.md).

## Known limits

- Validated on a single keyboard, in the 60% layout.
- Live mode formulas run inside the app: only open `.k5live` files from people you trust.

## License

GPL-3.0, see [LICENSE](LICENSE). libusb, statically embedded, is LGPL-2.1; notices are in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
