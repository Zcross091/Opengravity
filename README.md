# Opengravity IDE

**Opengravity IDE** is a focused, lightweight VS Code fork with an **Antigravity-style interface** and native **FreeLLM API** integration.

On first launch, Opengravity IDE opens in **Opengravity Dark** with the right-side **Agentic AI Chat** panel visible and a glassmorphic onboarding popup prompting you for your **FreeLLM unified API key** (`freellmapi-...`) and local base URL (`http://127.0.0.1:31415/v1`).

---

## Architecture

Instead of maintaining a massive permanent fork of `microsoft/vscode`, Opengravity uses a **clean overlay + built-in extension** strategy pinned in [`versions.json`](./versions.json):

```text
Opengravity IDE/
├── versions.json                     # Pinned upstream microsoft/vscode tag & Opengravity version
├── extensions/
│   ├── opengravity-ai/               # Built-in Agentic AI Chat + FreeLLM API client + Webview UI
│   └── opengravity-theme/            # "Opengravity Dark" theme
├── scripts/
│   ├── apply-overlay.mjs             # Patches product.json, default right-side panel, & default theme
│   ├── setup-vscode.ps1              # Clones pinned microsoft/vscode & links built-in extensions
│   ├── build-extensions.ps1          # Builds opengravity-ai (extension host + React Webview UI)
│   ├── launch-dev.ps1                # Compiles & launches Opengravity IDE in dev mode
│   ├── package-win-x64.ps1           # Builds local Windows x64 Electron package
│   └── release.ps1                   # Runs tests/builds, commits, and pushes to trigger CI release
└── .github/workflows/
    ├── ci.yml                        # Fast extension build, typecheck, and Vitest suite on push/PR
    └── build-ide.yml                 # Automated Windows x64 IDE build & GitHub Release on push to main
```

---

## Key Features

- **First-Run FreeLLM Onboarding**: Prompts for your `freellmapi-...` key inside the right-side Agentic AI Chat panel, validates live against `GET /v1/models`, and stores the key encrypted in your OS keychain via VS Code `SecretStorage`.
- **OpenAI-Compatible Streaming**: Streams responses via `POST /v1/chat/completions` (SSE) and populates the model selector from `/v1/models`.
- **Agentic Workspace Tools**: Supports `read_file`, `write_file`, `edit_file`, `list_dir`, `search_files`, and `run_command` with workspace-root path-traversal guards and human-in-the-loop approval cards for mutating actions.
- **Context Mentions**: Attach `@file:<path>` or `@selection` directly in chat prompts.

---

## Local Development

### Prerequisites (Windows x64)
- **Node.js 20+** and **Python 3.11+**
- **Git**
- **Visual Studio 2022 Build Tools** (Desktop development with C++ & Windows SDK) — required only if compiling the full `.vscode-upstream` Electron binary locally.

### Quick Commands

```powershell
# Build extensions (extension host + React Webview UI)
cmd /c npm run build:extensions

# Typecheck and run unit tests
cmd /c npm run typecheck --prefix extensions/opengravity-ai
cmd /c npm test --prefix extensions/opengravity-ai

# Clone & patch pinned microsoft/vscode into .vscode-upstream/
cmd /c npm run setup:vscode

# Launch Opengravity IDE in dev mode
cmd /c npm run dev

# Verify, commit, and push to trigger an automated GitHub Release
cmd /c npm run release
```

---

## Automated Builds & Releases

Every push to `main` (or `v*.*.*` tag) triggers [`.github/workflows/build-ide.yml`](./.github/workflows/build-ide.yml) on GitHub's `windows-latest` runner, which builds the extensions, clones `microsoft/vscode` at the tag in `versions.json`, applies the Opengravity overlay, packages `Opengravity-IDE-win32-x64-<release_tag>.zip`, and publishes a GitHub Release.
