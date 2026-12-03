import crypto from "node:crypto";
import fs from "node:fs";
import fsp from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";

export const DEFAULT_UPDATE_MANIFEST_URL =
  "https://github.com/Zcross091/Opengravity/releases/latest/download/latest.json";

export interface ReleaseManifest {
  version: string;
  tag: string;
  vscodeTag?: string;
  assetName: string;
  downloadUrl: string;
  sha256: string;
  publishedAt?: string;
  versionNotes?: string;  // Optional release notes or highlights
  releaseCommit?: string; // Git ref like SHA or short hash
}

export interface ParsedVersion {
  major: number;
  minor: number;
  patch: number;
  build: number;
}

export function parseReleaseTag(raw: string): ParsedVersion {
  const cleaned = raw.trim().replace(/^v/i, "");
  const match = cleaned.match(/^(\d+)\.(\d+)\.(\d+)(?:-build\.(\d+))?/);
  if (!match) {
    return { major: 0, minor: 0, patch: 0, build: 0 };
  }
  return {
    major: Number(match[1]),
    minor: Number(match[2]),
    patch: Number(match[3]),
    build: match[4] ? Number(match[4]) : 0,
  };
}

/**
 * Returns >0 if latest is newer than current, 0 if equal, <0 if older.
 */
export function compareVersions(currentRaw: string, latestRaw: string): number {
  const a = parseReleaseTag(currentRaw);
  const b = parseReleaseTag(latestRaw);
  if (b.major !== a.major) return b.major - a.major;
  if (b.minor !== a.minor) return b.minor - a.minor;
  if (b.patch !== a.patch) return b.patch - a.patch;
  return b.build - a.build;
}

export function isTrustedDownloadUrl(rawUrl: string, allowLocalhost = false): boolean {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return false;
  }

  if (allowLocalhost && (parsed.hostname === "127.0.0.1" || parsed.hostname === "localhost")) {
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  }

  if (parsed.protocol !== "https:") {
    return false;
  }

  if (parsed.hostname === "github.com") {
    return parsed.pathname.toLowerCase().startsWith("/zcross091/opengravity/");
  }

  return (
    parsed.hostname === "objects.githubusercontent.com" ||
    parsed.hostname === "release-assets.githubusercontent.com"
  );
}

export async function fetchReleaseManifest(
  manifestUrl: string,
  allowLocalhost = false,
  timeoutMs = 10000
): Promise<ReleaseManifest> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(manifestUrl, {
      method: "GET",
      headers: { Accept: "application/json" },
      signal: controller.signal,
    });

    if (!response.ok) {
      throw new Error(`Update check failed (HTTP ${response.status}).`);
    }

    const data = (await response.json()) as Partial<ReleaseManifest>;
    if (
      !data ||
      typeof data.version !== "string" ||
      typeof data.tag !== "string" ||
      typeof data.downloadUrl !== "string" ||
      typeof data.sha256 !== "string"
    ) {
      throw new Error("Invalid update manifest format.");
    }

    if (!isTrustedDownloadUrl(data.downloadUrl, allowLocalhost)) {
      throw new Error(`Untrusted update download URL: ${data.downloadUrl}`);
    }

    if (!/^[a-f0-9]{64}$/i.test(data.sha256.trim())) {
      throw new Error("Invalid SHA-256 checksum in update manifest.");
    }

    return {
      version: data.version,
      tag: data.tag,
      vscodeTag: data.vscodeTag,
      assetName: data.assetName || `Opengravity-IDE-win32-x64-${data.tag}.zip`,
      downloadUrl: data.downloadUrl,
      sha256: data.sha256.trim().toLowerCase(),
      publishedAt: data.publishedAt,
      versionNotes: data.versionNotes,
      releaseCommit: data.releaseCommit,
    };
  } catch (err) {
    if (err instanceof Error && err.name === "AbortError") {
      throw new Error("Timed out checking for Opengravity IDE updates.");
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

export async function downloadAndVerifyZip(
  manifest: ReleaseManifest,
  onProgress?: (percent: number) => void,
  allowLocalhost = false
): Promise<string> {
  if (!isTrustedDownloadUrl(manifest.downloadUrl, allowLocalhost)) {
    throw new Error(`Untrusted download URL: ${manifest.downloadUrl}`);
  }

  const updateDir = path.join(os.tmpdir(), "opengravity-update");
  await fsp.mkdir(updateDir, { recursive: true });
  const zipPath = path.join(updateDir, path.basename(manifest.assetName));

  const response = await fetch(manifest.downloadUrl, { method: "GET" });
  if (!response.ok || !response.body) {
    throw new Error(`Failed to download update (HTTP ${response.status}).`);
  }

  const totalBytes = Number(response.headers.get("content-length") ?? 0);
  const hash = crypto.createHash("sha256");
  const writer = fs.createWriteStream(zipPath);
  let downloaded = 0;

  try {
    const reader = response.body.getReader();
    while (true) {
      const { value, done } = await reader.read();
      if (done) {
        break;
      }
      hash.update(value);
      writer.write(value);
      downloaded += value.byteLength;
      if (totalBytes > 0 && onProgress) {
        onProgress(Math.min(100, Math.round((downloaded / totalBytes) * 100)));
      }
    }
    await new Promise<void>((resolve, reject) => {
      writer.end(() => resolve());
      writer.on("error", reject);
    });

    const actualHash = hash.digest("hex").toLowerCase();
    if (actualHash !== manifest.sha256.toLowerCase()) {
      await fsp.rm(zipPath, { force: true });
      throw new Error(
        `Update SHA-256 verification failed (expected ${manifest.sha256}, got ${actualHash}).`
      );
    }

    return zipPath;
  } catch (err) {
    writer.destroy();
    await fsp.rm(zipPath, { force: true }).catch(() => {});
    throw err;
  }
}

export async function stageAndLaunchWindowsUpdater(params: {
  zipPath: string;
  installDir: string;
  exeName: string;
  pid: number;
}): Promise<void> {
  const updateDir = path.dirname(params.zipPath);
  const stagingDir = path.join(updateDir, "staging");
  await fsp.rm(stagingDir, { recursive: true, force: true });
  await fsp.mkdir(stagingDir, { recursive: true });

  const scriptPath = path.join(updateDir, "apply-update.ps1");
  const scriptContent = `
param(
    [int]$ParentPid,
    [string]$ZipPath,
    [string]$StagingDir,
    [string]$InstallDir,
    [string]$ExeName
)
$ErrorActionPreference = "Stop"
while (Get-Process -Id $ParentPid -ErrorAction SilentlyContinue) {
    Start-Sleep -Milliseconds 400
}
Expand-Archive -Path $ZipPath -DestinationPath $StagingDir -Force
robocopy $StagingDir $InstallDir /E /IS /IT /R:5 /W:1 | Out-Null
Remove-Item -Recurse -Force $StagingDir -ErrorAction SilentlyContinue
Remove-Item -Force $ZipPath -ErrorAction SilentlyContinue
$ExePath = Join-Path $InstallDir $ExeName
if (Test-Path $ExePath) {
    Start-Process -FilePath $ExePath
}
`;
  await fsp.writeFile(scriptPath, scriptContent, "utf8");

  const child = spawn(
    "powershell.exe",
    [
      "-NoProfile",
      "-ExecutionPolicy",
      "Bypass",
      "-WindowStyle",
      "Hidden",
      "-File",
      scriptPath,
      "-ParentPid",
      String(params.pid),
      "-ZipPath",
      params.zipPath,
      "-StagingDir",
      stagingDir,
      "-InstallDir",
      params.installDir,
      "-ExeName",
      params.exeName,
    ],
    {
      detached: true,
      stdio: "ignore",
    }
  );
  child.unref();
}
