param(
    [string]$Message = "",
    [switch]$BumpPatch,
    [switch]$SkipChecks
)

$ErrorActionPreference = "Stop"
$RootDir = Split-Path -Parent $PSScriptRoot
Push-Location $RootDir

try {
    if (-not $SkipChecks) {
        Write-Host "Building extensions and running typecheck & unit tests..."
        & (Join-Path $PSScriptRoot "build-extensions.ps1")
        cmd /c npm run typecheck --prefix extensions/opengravity-ai
        if ($LASTEXITCODE -ne 0) { throw "Typecheck failed. Aborting release." }
        cmd /c npm test --prefix extensions/opengravity-ai
        if ($LASTEXITCODE -ne 0) { throw "Unit tests failed. Aborting release." }
    }

    $VersionsPath = Join-Path $RootDir "versions.json"
    $Versions = Get-Content $VersionsPath -Raw | ConvertFrom-Json

    if ($BumpPatch) {
        $Parts = $Versions.opengravityVersion.Split(".")
        $Parts[2] = [string]([int]$Parts[2] + 1)
        $Versions.opengravityVersion = ($Parts -join ".")
        $Versions | ConvertTo-Json -Depth 4 | Set-Content $VersionsPath -Encoding UTF8
        Write-Host "Bumped Opengravity version to $($Versions.opengravityVersion)"
    }

    $Status = git status --porcelain
    if (-not $Status) {
        Write-Host "No uncommitted changes found. Creating empty release trigger commit..."
        if (-not $Message) {
            $Message = "chore: release Opengravity IDE v$($Versions.opengravityVersion)"
        }
        git commit --allow-empty -m $Message
    } else {
        if (-not $Message) {
            $Message = "chore: update & release Opengravity IDE v$($Versions.opengravityVersion)"
        }
        git add -A
        git commit -m $Message
    }

    if ($LASTEXITCODE -ne 0) { throw "Git commit failed." }

    Write-Host "Pushing to origin main (GitHub Actions will build and release automatically)..."
    git push origin main
    if ($LASTEXITCODE -ne 0) { throw "Git push failed." }

    Write-Host "Done! Track the automated build & release at:"
    Write-Host "https://github.com/Zcross091/Opengravity/actions"
}
finally {
    Pop-Location
}
