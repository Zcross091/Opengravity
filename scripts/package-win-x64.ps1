$ErrorActionPreference = "Stop"
$RootDir = Split-Path -Parent $PSScriptRoot
$UpstreamDir = Join-Path $RootDir ".vscode-upstream"

if (-not (Test-Path $UpstreamDir)) {
    Write-Error "Upstream VS Code checkout not found at .vscode-upstream. Run 'npm run setup:vscode' first."
    exit 1
}

& (Join-Path $PSScriptRoot "build-extensions.ps1")

Push-Location $UpstreamDir
try {
    Write-Host "Building Windows x64 production package for Opengravity IDE..."
    cmd /c npm run gulp vscode-win32-x64-min
    if ($LASTEXITCODE -ne 0) { throw "Windows x64 packaging failed." }
    Write-Host "Packaged output available under .vscode-upstream\..\VSCode-win32-x64"
}
finally {
    Pop-Location
}
