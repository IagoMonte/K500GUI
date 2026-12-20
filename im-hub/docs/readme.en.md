# K500GUI

## The problem
The K500-B61 keyboard (60%, USB `258a:0049`) has per-key lighting, key remapping, macros and dozens of effects, but all of it is configured through a vendor program that only runs on Windows. On Linux the keyboard worked as a plain keyboard and nothing more.

## What was built
A Linux desktop app that does what the original program does, talking to the keyboard directly over USB:

- **Profiles**: several profile tabs, each with key remapping, per-key color, LED mode, brightness and speed.
- **Macros**: an editor with press and release steps, waits in milliseconds, cycles, recording from the keyboard and mouse, and up to 8 macros bound to keys.
- **Live mode**: lighting animations played live on the keyboard, described in `.k5live` files (JavaScript formula layers or keyframes), with preview, timeline and gallery. A small C service in the system tray keeps playing after the app is closed.
- **Write safety**: the app validates every packet before sending, writes all or nothing and enforces a minimum interval between writes, because a profile goes to the keyboard's flash memory.

## How to run
Linux only. Requirements: Go, Node.js, the Wails v2 CLI, `gcc`, `make` and WebKitGTK 4.1.

```
scripts/build.sh          # static libusb + live service + Wails app
build/bin/K500GUI
```

If the system denies USB access, the app shows a prompt and offers, at your choice, a one-time elevation or a permanent `udev` rule. Nothing is changed without your consent.

Tests: `go test ./...`, `cd frontend && npm test` and `scripts/unit-dom.sh`. The E2E scenarios (`scripts/e2e.sh`) drive the real UI against a fake keyboard.

## Known limits
- Validated on a single keyboard, in the 60% layout.
- The keyboard's configuration cannot be read back; the app keeps its own copy in `~/.config/k500gui/`.
- Keyboard functions that were not decoded are blocked instead of guessed.

## Next steps
Publish the first tag-versioned release. CI/CD (unit tests and build on every push, Linux binary in Releases per tag) is already configured in `.github/workflows/`.

## License
GPL-3.0. libusb, statically embedded, is LGPL-2.1; the notices are in `THIRD_PARTY_NOTICES.md`.
