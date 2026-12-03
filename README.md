<p align="center">
  <img src="docs/banner.svg" alt="Opengravity IDE banner" width="100%">
</p>

# Opengravity IDE

**A lightweight, MIT-licensed VS Code distribution with an Antigravity-style agentic AI chat panel powered by your own local FreeLLM API — zero token bills.**

[![CI](https://github.com/Zcross091/opengravity/actions/workflows/ci.yml/badge.svg)](https://github.com/Zcross091/opengravity/actions/workflows/ci.yml)
[![Build](https://github.com/Zcross091/opengravity/actions/workflows/build-ide.yml/badge.svg)](https://github.com/Zcross091/opengravity/actions/workflows/build-ide.yml)
[![Release](https://img.shields.io/github/v/release/Zcross091/Opengravity?include_prereleases&label=release)](https://github.com/Zcross091/Opengravity/releases/latest)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](./LICENSE)

---

## Demo

<p align="center">
  <img src="docs/demo.gif" alt="Opengravity IDE demo" width="100%">
</p>

> Prefer full resolution? Watch [docs/demo.mp4](./docs/demo.mp4) or visit the [Opengravity IDE website](https://zcross091.github.io/Opengravity/).

---

## Quickstart (Windows x64)

### Option 1 — One-Command Install (Latest Release)

Run in PowerShell to download, verify SHA-256, and extract the latest **Opengravity IDE** build to `%LOCALAPPDATA%\OpengravityIDE`:

```powershell
$m = Invoke-RestMethod "https://github.com/Zcross091/Opengravity/releases/latest/download/latest.json"
$zip = "$env:TEMP\$($m.assetName)"; Invoke-WebRequest $m.downloadUrl -OutFile $zip
if ((Get-FileHash $zip -Algorithm SHA256).Hash.ToLower() -ne $m.sha256) { throw "Checksum mismatch!" }
$dest = "$env:LOCALAPPDATA\OpengravityIDE"; Expand-Archive $zip $dest -Force
Start-Process "$dest\Opengravity.exe"
```

### Option 2 — Build & Test From Source

```powershell
git clone https://github.com/Zcross091/Opengravity.git
cd Opengravity
cmd /c npm run build:extensions
cmd /c npm test --prefix extensions/opengravity-ai
```

> Full VS Code binary compilation (`npm run setup:vscode` / `npm run dev`) requires **Node.js 20+**, **Python 3.11+**, **Git**, and **Visual Studio 2022 Build Tools (C++)**.

---

## Features

- **Agentic AI chat**: a right-side panel assistant that reads, writes, edits, creates directories, searches, and lists files inside your workspace, and runs shell commands.
- **Human-in-the-loop approvals**: mutating actions (`write_file`, `edit_file`, `run_command`) show an approval card with a diff preview or exact command before running.
- **FreeLLM integration**: streams responses via `POST /v1/chat/completions` and populates the model selector from `GET /v1/models`.
- **Guided first-run setup**: prompts for your `freellmapi-...` key, validates it live against your local endpoint, and stores it encrypted in your OS keychain via VS Code `SecretStorage`.
- **Context mentions**: attach `@file:<path>` or `@selection` directly in prompts.
- **Workspace safety**: all file/directory tools are dynamically scoped to the currently open workspace folder with path-traversal and symlink-escape guards.
- **In-app updates**: checks `latest.json` on startup, verifies SHA-256 checksums, and relaunches cleanly.

---

## Architecture

<p align="center">
  <img src="docs/architecture.svg" alt="Opengravity IDE architecture diagram" width="90%">
</p>

```text
opengravity/
├── versions.json                  # Pinned VS Code tag (1.96.4) & Opengravity version
├── extensions/
│   ├── opengravity-ai/            # Agentic AI chat: extension host, FreeLLM client, React webview
│   └── opengravity-theme/         # "Opengravity Dark" color theme
├── docs/                          # Banner, social preview, architecture diagram, and demo media
├── patches/                       # Patches applied to the upstream VS Code tree
├── scripts/                       # Setup, build, launch, packaging, manifest, and release scripts
├── index.html & site/             # Landing page
└── .github/workflows/
    ├── ci.yml                     # Build, typecheck, and Vitest suite on push/PR
    └── build-ide.yml              # Automated Windows x64 build & GitHub Release
```

---

## First Run & Troubleshooting

1. Start your local **FreeLLM API** app (default endpoint: `http://127.0.0.1:31415/v1`).
2. Launch **Opengravity IDE**.
3. Enter your `freellmapi-...` key in the onboarding popup and click **Connect & Save**.

### First Likely Failure: `"Could not reach FreeLLM API at http://127.0.0.1:31415/v1"`
- **Cause**: The separate FreeLLM API app is not running yet, or is listening on a different port.
- **Fix**: Start the FreeLLM API app, verify its OpenAI base URL in its **Keys** tab, then click **Key** in the Opengravity AI header and re-save.

---

## Commands & Configuration

| Command | Purpose |
| --- | --- |
| `npm run build:extensions` | Build the extension host and React webview |
| `npm run test:extensions` | Run extension unit tests (Vitest) |
| `npm run setup:vscode` | Clone pinned VS Code tag into `.vscode-upstream/` and apply overlay |
| `npm run dev` | Compile and launch Opengravity IDE in development mode |
| `npm run package:win64` | Build a local Windows x64 package |
| `npm run release` | Run checks, commit, and push to trigger an automated GitHub Release |

| Setting | Default | Description |
| --- | --- | --- |
| `opengravity.freellm.baseUrl` | `http://127.0.0.1:31415/v1` | OpenAI-compatible endpoint for chat and `/v1/models` |
| `opengravity.agent.autoApproveReads` | `true` | Auto-run read-only tools (`read_file`, `list_dir`, `search_files`) |
| `opengravity.updates.autoCheck` | `true` | Check for new releases on startup |
| `opengravity.updates.manifestUrl` | `.../releases/latest/download/latest.json` | Release manifest URL for in-app updates |

---

## License

MIT — see [LICENSE](./LICENSE).
