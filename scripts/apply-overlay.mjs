import fs from "node:fs";
import path from "node:path";

const upstreamDir = process.argv[2];
if (!upstreamDir) {
  console.error("Usage: node apply-overlay.mjs <upstream-vscode-dir>");
  process.exit(1);
}

// 1. Update product.json with Opengravity IDE branding & built-in extensions
const productPath = path.join(upstreamDir, "product.json");
if (fs.existsSync(productPath)) {
  const product = JSON.parse(fs.readFileSync(productPath, "utf8"));
  Object.assign(product, {
    nameShort: "Opengravity",
    nameLong: "Opengravity IDE",
    applicationName: "opengravity",
    dataFolderName: ".opengravity",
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

  const builtIn = Array.isArray(product.builtInExtensions) ? product.builtInExtensions : [];
  for (const name of ["opengravity-ai", "opengravity-theme"]) {
    if (!builtIn.some((e) => e?.name === name)) {
      builtIn.push({ name, version: "0.1.0", repo: "local" });
    }
  }
  product.builtInExtensions = builtIn;

  fs.writeFileSync(productPath, JSON.stringify(product, null, "\t") + "\n", "utf8");
  console.log("Updated product.json for Opengravity IDE.");
}

// 2. Patch workbench default layout so Secondary Side Bar (right side) is visible on first launch
const layoutPath = path.join(upstreamDir, "src/vs/workbench/browser/layout.ts");
if (fs.existsSync(layoutPath)) {
  let layoutSrc = fs.readFileSync(layoutPath, "utf8");
  if (!layoutSrc.includes("OPENGRAVITY_DEFAULT_AUX_BAR")) {
    layoutSrc = layoutSrc.replace(
      /auxiliaryBar:\s*\{\s*hidden:\s*true/,
      "/* OPENGRAVITY_DEFAULT_AUX_BAR */ auxiliaryBar: {\n\t\t\t\thidden: false"
    );
    fs.writeFileSync(layoutPath, layoutSrc, "utf8");
    console.log("Patched workbench layout to show right-side Secondary Side Bar by default.");
  }
}

// 3. Patch default color theme to Opengravity Dark
const themeConfigPath = path.join(
  upstreamDir,
  "src/vs/workbench/services/themes/common/themeConfiguration.ts"
);
if (fs.existsSync(themeConfigPath)) {
  let themeSrc = fs.readFileSync(themeConfigPath, "utf8");
  if (!themeSrc.includes("Opengravity Dark")) {
    themeSrc = themeSrc.replace(
      /DEFAULT_THEME_SETTING_VALUE\s*=\s*['"][^'"]+['"]/,
      `DEFAULT_THEME_SETTING_VALUE = 'Opengravity Dark'`
    );
    fs.writeFileSync(themeConfigPath, themeSrc, "utf8");
    console.log("Patched default color theme to Opengravity Dark.");
  }
}
