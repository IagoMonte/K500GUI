# Architecture

## Overview
A Wails v2 application: Go backend, plain JavaScript UI (no TypeScript) built by Vite with Tailwind v4. The frontend never talks to USB: it only calls Go methods exposed by Wails.

```
Frontend (JS)  ──Wails──▶  App (Go)  ──▶  internal/hardware  ──libusb──▶  keyboard
     │                        │
     │                        └─▶ internal/livesvc ──Unix socket──▶ k500live (C, tray)
     └─ effect simulator and Live mode (in-browser preview)
```

## Go packages
| Package | Role |
| --- | --- |
| `internal/profile` | data model: profiles, LED modes, macros and session state |
| `internal/keyboard` | 60/65/70/100% layouts, key → LED cell map |
| `internal/actions` | catalog of actions a key can have |
| `internal/flashmap` | reads and writes the 1032-byte packets (color, key map, effect, macro) and their validation |
| `internal/pack` | builds the profile packets and the Live mode frames file |
| `internal/hardware` | the only gateway to USB (`Link`), `pkexec` elevated helper, `udev` rule |
| `internal/livesvc` | client of the live service |
| `native/k500live` | C service (~1 MB RAM): plays frames in a loop and shows the tray icon over D-Bus |

## Decisions
- **All or nothing**: a profile is 3 to 4 packets; `Link` validates all of them before sending the first and enforces 5 s between writes. Writing in a loop would wear out the keyboard's flash.
- **Go is the source of truth for the format**: the frontend gets layouts, actions and initial state from the bindings, and UI tests use that same data.
- **Embedded libusb**: built from source, static, checksum pinned in `scripts/build-libusb.sh`. The binary does not depend on an installed libusb.
- **Permission is the user's call**: without access the app explains and asks; it never changes system rules on its own.
- **Explicit limitation instead of a guess**: a profile with an action the app does not understand is refused on load.
- **Live mode in two stages**: JavaScript renders the `.k5live` into frames; Go applies gamma and the cell map and writes the file the C service plays.
- **Formulas in a Web Worker**: formula layer code runs in a worker, with no DOM, no app functions and a time limit. The worker's network access is not blocked, so only open formulas from people you trust.

## Tests
- Go: `go test ./...` (includes the C service tested against the real binary).
- Frontend: `npm test` (pure modules) and `scripts/unit-dom.sh` (UI modules in a Chromium with the real DOM).
- E2E: `scripts/e2e.sh` drives the real UI against the real Go with a fake keyboard; local only.
