<p align="center">
  <img src="docs/banner.svg" alt="Opengravity IDE banner" width="100%">
</p>

# Opengravity IDE

[![CI](https://github.com/Zcross091/opengravity/actions/workflows/ci.yml/badge.svg)](https://github.com/Zcross091/opengravity/actions/workflows/ci.yml)
[![Build](https://github.com/Zcross091/opengravity/actions/workflows/build-ide.yml/badge.svg)](https://github.com/Zcross091/opengravity/actions/workflows/build-ide.yml)

Opengravity IDE is a lightweight, open-source code editor built on [Visual Studio Code](https://github.com/microsoft/vscode). It adds an Antigravity-style interface, an agentic AI chat panel, and native integration with the [FreeLLM API](http://127.0.0.1:31415/v1).

The project is distributed as an overlay on top of a pinned upstream VS Code release, rather than as a long-lived fork of the VS Code source.

## Features

- **Agentic AI chat**: a side-panel assistant that can read, write, edit, search, and list files in your workspace, and run shell commands.
- **Human-in-the-loop approvals**: mutating actions (file edits and command execution) are shown as approval cards and run only after you confirm.
- **FreeLLM integration**: streams responses from any OpenAI-compatible `POST /v1/chat/completions` endpoint and populates the model selector from `GET /v1/models`.
- **Guided first-run setup**: prompts for your API key, validates it against the local endpoint, and stores it in the operating system keychain through VS Code `SecretStorage`.
- **Context mentions**: attach a file with `@file:<path>` or the current editor selection with `@selection` directly in a prompt.
- **Workspace safety**: all file tools are confined to the workspace root, with path-traversal guards.
- **Opengravity Dark theme**: a dark theme that is applied by default.

## Architecture

<p align="center">
  <img src="docs/architecture.svg" alt="Opengravity IDE architecture diagram" width="90%">
</p>

The repository layout:

```text
opengravity/
├── versions.json                  # Pinned VS Code version and Opengravity version
├── extensions/
│   ├── opengravity-ai/            # Agentic AI chat: extension host, FreeLLM client, React webview
│   │   ├── src/                   # Extension source (agent, api, auth, webview, tests)
│   │   └── webview-ui/            # React + Vite chat interface
│   └── opengravity-theme/         # "Opengravity Dark" color theme
├── docs/                          # Images used in this README
├── patches/                       # Patch files (applied first; if they fail, overlay kicks in)
├── scripts/                       # Setup, build, launch, packaging, and release scripts
│   ├── apply-overlay.mjs          # Fallback overlay: product.json branding + layout/theme defaults
│   ├── build-extensions.ps1
│   ├── launch-dev.ps1
│   ├── package-win-x64.ps1
│   ├── release.ps1
│   └── setup-vscode.ps1
└── .github/workflows/
    ├── ci.yml                     # Build, typecheck, and tests on every push and pull request
    └── build-ide.yml              # Windows x64 build and GitHub Release on push to main
```

### How the overlay works

`setup:vscode` clones the pinned VS Code tag into `.vscode-upstream/` and then:

1. Applies each `.patch` file from `patches/` via `git apply`. If a patch already exists in the current upstream or fails to apply cleanly, it falls back to `apply-overlay.mjs`, which modifies three upstream artifacts directly:
   - `product.json` — renames the app, sets the data folder to `.opengravity`, and registers the `opengravity://` protocol.
   - `src/vs/workbench/browser/layout.ts` — shows the right-side auxiliary bar by default.
   - `src/vs/workbench/services/themes/common/themeConfiguration.ts` — sets "Opengravity Dark" as the default theme.

2. Creates a junction link for each built-in extension (`opengravity-ai`, `opengravity-theme`) into `.vscode-upstream/extensions/`, so VS Code bundles them as built-ins.

Prefer modifying `patches/` for stable, upstream-versioned changes. Use the overlay only for behavioral defaults that are unlikely to change across VS Code releases, or as a fallback when a patch no longer applies.

## Requirements

**Runtime**

- A running FreeLLM-compatible server at `http://127.0.0.1:31415/v1` (the default), and an API key that starts with `freellmapi-`.

**Development (Windows x64)**

- Node.js 20 or later
- Python 3.11 or later
- Git
- Visual Studio 2022 Build Tools with the *Desktop development with C++* workload and the Windows SDK. These are required only when compiling the full VS Code Electron binary locally.

## Getting Started

Clone the repository and install the extension dependencies:

```powershell
git clone https://github.com/Zcross091/opengravity.git
cd opengravity
```

Common commands (run from the repository root):

| Command | Purpose |
| --- | --- |
| `npm run build:extensions` | Build the extension host and the React webview |
| `npm run test:extensions` | Run the extension unit tests (Vitest) |
| `npm run setup:vscode` | Clone the pinned VS Code tag into `.vscode-upstream/` and apply the overlay |
| `npm run dev` | Compile and launch Opengravity IDE in development mode |
| `npm run package:win64` | Build a local Windows x64 package |
| `npm run release` | Run checks, commit, and push to trigger an automated release |

On Windows, the npm scripts call PowerShell and `cmd` directly. If you run them from another shell, prefix them with `cmd /c`.

To typecheck and test the extension on its own:

```powershell
cmd /c npm run typecheck --prefix extensions/opengravity-ai
cmd /c npm test --prefix extensions/opengravity-ai
```

## First Run

1. Launch Opengravity IDE. It opens with the Opengravity Dark theme and the Agentic AI Chat panel on the right.
2. Enter your `freellmapi-...` key in the onboarding prompt, and confirm the local base URL (`http://127.0.0.1:31415/v1`).
3. Choose a model from the selector and start chatting.

## Releases and Continuous Integration

- **CI** (`ci.yml`) runs the extension build, typecheck, and Vitest suite on every push and pull request.
- **Release** (`build-ide.yml`) runs on pushes to `main` and on `v*.*.*` tags. It builds on `windows-2022`, clones the VS Code tag set in `versions.json`, applies the overlay, packages `Opengravity-IDE-win32-x64-<release_tag>.zip`, and publishes a GitHub Release.

To cut a release, update the version in `versions.json`, then run `npm run release`.

## Configuration

| Setting | Default | Description |
| --- | --- | --- |
| FreeLLM base URL | `http://127.0.0.1:31415/v1` | OpenAI-compatible endpoint used for chat and model discovery |
| API key | (none) | Stored encrypted in the OS keychain via `SecretStorage` |

### Update Settings

| Setting | Default | Description |
| --- | --- | --- |
| `opengravity.updates.autoCheck` | `true` | Automatically check for updates on startup |
| `opengravity.updates.manifestUrl` | `https://github.com/Zcross091/Opengravity/releases/latest/download/latest.json` | Release manifest URL |
| `opengravity.updates.includeNotes` | `true` | Show release notes in update notifications |

## Known Limitations

- Packaged builds target Windows x64 only (via `windows-2022` on CI and `gulp vscode-win32-x64-min` locally).
- The overlay depends on the pinned upstream VS Code version in `versions.json`. Upgrading VS Code requires re-validating any `.patch` files against the new tag — if a patch no longer applies cleanly, `apply-overlay.mjs` acts as a fallback, but behavioral differences between versions may still break assumptions.
- The chat requires a reachable FreeLLM-compatible server; without one, model discovery (`GET /v1/models`) and responses (`POST /v1/chat/completions`) will fail.
- Native build tooling (Visual Studio 2022 Build Tools + Desktop development with C++ workload) is required only for compiling the full Electron binary on Windows. Running the extension in a pre-built IDE does not require it.

## Contributing

Issues and pull requests are welcome. Before submitting a change:

1. Run `npm run typecheck` and `npm run test:extensions`.
2. Keep changes to the extension inside `extensions/opengravity-ai/` where possible, and keep upstream changes minimal — prefer adding or updating `.patch` files in `patches/` over modifying `scripts/apply-overlay.mjs`. Only edit the overlay when a change is truly orthogonal to any specific upstream release.
3. Describe what changed and how you tested it in the pull request. Include any patch-failure evidence (e.g., which upstream method signature shifted) if your change is intended to update the overlay.

## License

Released under the [MIT License](LICENSE). Opengravity IDE builds on [Visual Studio Code](https://github.com/microsoft/vscode), which is also MIT-licensed.
