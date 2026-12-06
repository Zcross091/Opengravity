import fs from "node:fs";
import path from "node:path";
import { execSync } from "node:child_process";

const upstreamDir = process.argv[2];
if (!upstreamDir) {
  console.error("Usage: node apply-overlay.mjs <upstream-vscode-dir>");
  process.exit(1);
}

const rootDir = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1")), "..");
let versions = { opengravityVersion: "0.1.0", vscodeTag: "1.96.4" };
const versionsPath = path.join(rootDir, "versions.json");
if (fs.existsSync(versionsPath)) {
  versions = JSON.parse(fs.readFileSync(versionsPath, "utf8"));
}
const releaseTag = process.env.RELEASE_TAG || `v${versions.opengravityVersion}`;

// 1. Update product.json with Opengravity IDE branding & version metadata
// This is NOT a diff — it's a JSON manipulation that must run after git apply
const productPath = path.join(upstreamDir, "product.json");
if (fs.existsSync(productPath)) {
  const product = JSON.parse(fs.readFileSync(productPath, "utf8"));
  Object.assign(product, {
    nameShort: "Opengravity",
    nameLong: "Opengravity IDE",
    applicationName: "opengravity",
    dataFolderName: ".opengravity",
    opengravityVersion: versions.opengravityVersion,
    opengravityTag: releaseTag,
    win32MutexName: "opengravityide",
    licenseName: "MIT",
    win32DirName: "Opengravity IDE",
    win32NameVersion: "Opengravity IDE",
    win32RegValueName: "OpengravityIDE",
    win32AppUserModelId: "Opengravity.IDE",
    win32ShellNameShort: "Open&gravity",
    darwinBundleIdentifier: "com.opengravity.ide",
    linuxIconName: "opengravity-ide",
    urlProtocol: "opengravity",
  });

  // Note: Local extensions copied into vscode/extensions/ are automatically bundled as built-in.
  // Do NOT add them to product.json's builtInExtensions (which is only for remote GitHub/Marketplace downloads).

  fs.writeFileSync(productPath, JSON.stringify(product, null, "\t") + "\n", "utf8");
  console.log("Updated product.json for Opengravity IDE.");
}

// 2-5. Apply git patches for layout, viewsExtensionPoint, chat.contribution, theme service
const PATCHES = [
  "002-antigravity-layout.patch",
  "003-auxiliarybar-support.patch",
  "004-disable-copilot-ui.patch",
  "005-default-theme.patch",
];

for (const patch of PATCHES) {
  const patchPath = path.join(rootDir, "patches", patch);
  if (fs.existsSync(patchPath)) {
    try {
      execSync(`git apply --whitespace=nowarn "${patchPath}"`, { cwd: upstreamDir, stdio: "inherit" });
      console.log(`Applied ${patch}`);
    } catch (err) {
      console.error(`Failed to apply ${patch}:`, err.message);
      process.exit(1);
    }
  } else {
    console.warn(`Warning: Patch file ${patch} not found at ${patchPath}`);
  }
}

console.log("Overlay applied successfully.");