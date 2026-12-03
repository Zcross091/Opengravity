$ErrorActionPreference = "Stop"
$RootDir = Split-Path -Parent $PSScriptRoot
$UpstreamDir = Join-Path $RootDir ".vscode-upstream"

& (Join-Path $PSScriptRoot "build-extensions.ps1")

if (-not (Test-Path $UpstreamDir)) {
    Write-Error "Upstream VS Code checkout not found at .vscode-upstream. Run 'npm run setup:vscode' first."
    exit 1
}

Push-Location $UpstreamDir
try {
    Write-Host "Compiling VS Code & launching Opengravity IDE..."
    cmd /c npm run compile
    if ($LASTEXITCODE -ne 0) { throw "VS Code compile failed." }
    & (Join-Path $UpstreamDir "scripts\code.bat")
}
finally {
    Pop-Location
}
