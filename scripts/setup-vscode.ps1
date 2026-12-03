param(
    [string]$VsCodeTag = "",
    [switch]$Force
)

$ErrorActionPreference = "Stop"
$RootDir = Split-Path -Parent $PSScriptRoot
$UpstreamDir = Join-Path $RootDir ".vscode-upstream"

if (-not $VsCodeTag) {
    $Versions = Get-Content (Join-Path $RootDir "versions.json") -Raw | ConvertFrom-Json
    $VsCodeTag = $Versions.vscodeTag
}

if ($Force -and (Test-Path $UpstreamDir)) {
    Write-Host "Removing existing .vscode-upstream..."
    Remove-Item -Recurse -Force $UpstreamDir
}

if (-not (Test-Path $UpstreamDir)) {
    Write-Host "Cloning microsoft/vscode tag $VsCodeTag (shallow)..."
    git clone --depth 1 --branch $VsCodeTag https://github.com/microsoft/vscode.git $UpstreamDir
    if ($LASTEXITCODE -ne 0) { throw "Failed to clone microsoft/vscode." }
} else {
    Write-Host "Using existing .vscode-upstream directory."
}

Push-Location $UpstreamDir
try {
    $PatchesDir = Join-Path $RootDir "patches"
    $PatchFiles = Get-ChildItem -Path $PatchesDir -Filter "*.patch" | Sort-Object Name

    foreach ($Patch in $PatchFiles) {
        Write-Host "Applying patch $($Patch.Name)..."
        git apply --check $Patch.FullName 2>$null
        if ($LASTEXITCODE -eq 0) {
            git apply $Patch.FullName
        } else {
            Write-Warning "Patch $($Patch.Name) did not apply cleanly via git apply (may already be applied or tag shifted). Running fallback overlay script..."
            node (Join-Path $RootDir "scripts\apply-overlay.mjs") $UpstreamDir
            break
        }
    }

    # Link built-in Opengravity extensions into .vscode-upstream/extensions/
    $BuiltinExtensions = @("opengravity-ai", "opengravity-theme")
    foreach ($Ext in $BuiltinExtensions) {
        $Source = Join-Path $RootDir "extensions\$Ext"
        $Target = Join-Path $UpstreamDir "extensions\$Ext"
        if (Test-Path $Target) {
            Remove-Item -Recurse -Force $Target
        }
        cmd /c mklink /J "`"$Target`"" "`"$Source`"" | Out-Null
        Write-Host "Linked built-in extension: $Ext"
    }

    Write-Host "Installing VS Code upstream dependencies..."
    cmd /c npm ci
    if ($LASTEXITCODE -ne 0) { throw "npm ci failed in .vscode-upstream." }
}
finally {
    Pop-Location
}

Write-Host "Opengravity IDE upstream setup complete."
