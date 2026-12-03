$ErrorActionPreference = "Stop"
$RootDir = Split-Path -Parent $PSScriptRoot
$AiExtDir = Join-Path $RootDir "extensions\opengravity-ai"
$WebviewDir = Join-Path $AiExtDir "webview-ui"

Write-Host "Installing opengravity-ai extension host dependencies..."
Push-Location $AiExtDir
try {
    cmd /c npm install
    if ($LASTEXITCODE -ne 0) { throw "Failed to install opengravity-ai dependencies." }
}
finally {
    Pop-Location
}

Write-Host "Installing opengravity-ai webview-ui dependencies..."
Push-Location $WebviewDir
try {
    cmd /c npm install
    if ($LASTEXITCODE -ne 0) { throw "Failed to install webview-ui dependencies." }
    Write-Host "Building webview-ui..."
    cmd /c npm run build
    if ($LASTEXITCODE -ne 0) { throw "Failed to build webview-ui." }
}
finally {
    Pop-Location
}

Write-Host "Building opengravity-ai extension host..."
Push-Location $AiExtDir
try {
    cmd /c npm run build
    if ($LASTEXITCODE -ne 0) { throw "Failed to build opengravity-ai." }
}
finally {
    Pop-Location
}

Write-Host "All Opengravity extensions built successfully."
