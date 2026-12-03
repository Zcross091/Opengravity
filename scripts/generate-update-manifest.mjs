#!/usr/bin/env node
/**
 * Generate the `latest.json` update manifest for Opengravity IDE releases.
 *
 * Usage:
 *   node scripts/generate-update-manifest.mjs <zip-path> [--out <output-file>] [--notes <text>]
 *
 * Expected environment variables:
 *   RELEASE_TAG         - e.g. v0.1.0-build.8 (required)
 *   OPENGRAVITY_VERSION - e.g. 0.1.0 (required)
 *   VSCODE_TAG          - e.g. 1.96.4 (optional)
 *   GITHUB_SERVER_URL   - e.g. https://github.com (default)
 *   GITHUB_REPOSITORY   - e.g. Zcross091/Opengravity
 *   GITHUB_SHA          - commit SHA of the release
 *
 * Output: a JSON file compatible with extensions/opengravity-ai/src/updates/UpdateService.ts
 * (ReleaseManifest shape). The manifest is uploaded as an additional release asset so
 * DEFAULT_UPDATE_MANIFEST_URL resolves to it.
 */

import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";

const args = process.argv.slice(2);
const zipPath = args[0];
const outIdx = args.indexOf("--out");
const notesIdx = args.indexOf("--notes");

if (!zipPath || !fs.existsSync(zipPath)) {
  console.error("Usage: node generate-update-manifest.mjs <zip-path> [--out <file>] [--notes <text>]");
  console.error("Error: zip file not found:", zipPath);
  process.exit(1);
}

const releaseTag = process.env.RELEASE_TAG;
const ogVersion = process.env.OPENGRAVITY_VERSION;
const vscodeTag = process.env.VSCODE_TAG || undefined;
const repo = process.env.GITHUB_REPOSITORY || "Zcross091/Opengravity";
const serverUrl = process.env.GITHUB_SERVER_URL || "https://github.com";
const commitSha = process.env.GITHUB_SHA || undefined;
const notes = notesIdx >= 0 && args[notesIdx + 1] ? args[notesIdx + 1] : undefined;

if (!releaseTag || !ogVersion) {
  console.error("Error: RELEASE_TAG and OPENGRAVITY_VERSION environment variables are required.");
  process.exit(1);
}

const assetName = path.basename(zipPath);
const downloadUrl = `${serverUrl}/${repo}/releases/download/${releaseTag}/${encodeURIComponent(assetName)}`;

// Compute SHA-256 of the zip in streaming mode to avoid loading it fully into memory.
const hash = crypto.createHash("sha256");
await new Promise((resolve, reject) => {
  const stream = fs.createReadStream(zipPath);
  stream.on("data", (chunk) => hash.update(chunk));
  stream.on("end", resolve);
  stream.on("error", reject);
});
const sha256 = hash.digest("hex");

const manifest = {
  version: ogVersion,
  tag: releaseTag,
  ...(vscodeTag ? { vscodeTag } : {}),
  assetName,
  downloadUrl,
  sha256,
  publishedAt: new Date().toISOString(),
  ...(notes ? { versionNotes: notes } : {}),
  ...(commitSha ? { releaseCommit: commitSha } : {}),
};

const outFile = outIdx >= 0 && args[outIdx + 1] ? args[outIdx + 1] : "latest.json";
fs.writeFileSync(outFile, JSON.stringify(manifest, null, 2) + "\n", "utf8");

console.log(`Generated ${outFile}:`);
console.log(JSON.stringify(manifest, null, 2));
