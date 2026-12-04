import fs from "node:fs";
import path from "node:path";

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

// 2. Patch workbench default layout so Secondary Side Bar (right side) is visible on first launch
const layoutPath = path.join(upstreamDir, "src/vs/workbench/browser/layout.ts");
if (fs.existsSync(layoutPath)) {
  let layoutSrc = fs.readFileSync(layoutPath, "utf8");
  if (!layoutSrc.includes("OPENGRAVITY_DEFAULT_AUX_BAR")) {
    const auxKeyPattern =
      /(AUXILIARYBAR_HIDDEN:\s*new RuntimeStateKey<boolean>\('auxiliaryBar\.hidden',\s*StorageScope\.WORKSPACE,\s*StorageTarget\.MACHINE,\s*)true(\s*\))/;
    if (auxKeyPattern.test(layoutSrc)) {
      layoutSrc = layoutSrc.replace(
        auxKeyPattern,
        "/* OPENGRAVITY_DEFAULT_AUX_BAR */ $1false$2"
      );
      fs.writeFileSync(layoutPath, layoutSrc, "utf8");
      console.log("Patched layout.ts: AUXILIARYBAR_HIDDEN default set to false.");
    } else {
      console.warn("Warning: Could not match AUXILIARYBAR_HIDDEN in layout.ts.");
    }
  }
}

// 3. Enable native `viewsContainers.auxiliarybar` support so Opengravity AI docks on the right natively
const viewsExtPath = path.join(
  upstreamDir,
  "src/vs/workbench/api/browser/viewsExtensionPoint.ts"
);
if (fs.existsSync(viewsExtPath)) {
  let viewsSrc = fs.readFileSync(viewsExtPath, "utf8");
  if (!viewsSrc.includes("OPENGRAVITY_AUXILIARYBAR_SUPPORT")) {
    viewsSrc = viewsSrc.replace(
      /('panel':\s*\{\s*type:\s*'array',\s*items:\s*viewsContainerSchema\s*\})/,
      `$1,\n\t\t\t/* OPENGRAVITY_AUXILIARYBAR_SUPPORT */ 'auxiliarybar': {\n\t\t\t\ttype: 'array',\n\t\t\t\titems: viewsContainerSchema\n\t\t\t}`
    );
    viewsSrc = viewsSrc.replace(
      /(case 'panel':[\s\S]*?break;)/,
      `$1\n\t\t\t\t\tcase 'auxiliarybar':\n\t\t\t\t\t\tthis.registerCustomViewContainers(value, description, 1, existingViewContainers, ViewContainerLocation.AuxiliaryBar);\n\t\t\t\t\t\tbreak;`
    );
    fs.writeFileSync(viewsExtPath, viewsSrc, "utf8");
    console.log("Patched viewsExtensionPoint.ts to support viewsContainers.auxiliarybar.");
  }
}

// 4. Cut off built-in Copilot command center icon & setup prompts
const chatContribPath = path.join(
  upstreamDir,
  "src/vs/workbench/contrib/chat/browser/chat.contribution.ts"
);
if (fs.existsSync(chatContribPath)) {
  let chatSrc = fs.readFileSync(chatContribPath, "utf8");
  if (!chatSrc.includes("OPENGRAVITY_DISABLE_COPILOT_UI")) {
    chatSrc = chatSrc.replace(
      /('chat\.commandCenter\.enabled':\s*\{[\s\S]*?default:\s*)true/,
      "/* OPENGRAVITY_DISABLE_COPILOT_UI */ $1false"
    );
    chatSrc = chatSrc.replace(
      /('chat\.experimental\.offerSetup':\s*\{[\s\S]*?default:\s*)isNative/,
      "$1false"
    );
    // Removing unused isNative import to prevent min-build mangler error: "'$p' is declared but its value is never read."
    const isNativeUseCount = (chatSrc.match(/\bisNative\b/g) || []).length;
    if (isNativeUseCount === 1) {
      chatSrc = chatSrc.replace(
        /(import\s*\{[^}]*?)\b,?\s*isNative\b\s*([^}]*\}\s*from\s*'[^']*';)/,
        (m, before, after) => `${before}${after}`.replace(/,\s*,/, ",").replace(/\{\s*,/, "{").replace(/,\s*\}/, " }")
      );
      console.log("Removed unused isNative import from chat.contribution.ts.");
    }
    fs.writeFileSync(chatContribPath, chatSrc, "utf8");
    console.log("Patched chat.contribution.ts to hide Copilot command center & setup prompts.");
  }
}

// 5. Patch default color theme to Opengravity Dark in workbenchThemeService.ts
const themeServicePath = path.join(
  upstreamDir,
  "src/vs/workbench/services/themes/common/workbenchThemeService.ts"
);
if (fs.existsSync(themeServicePath)) {
  let themeSrc = fs.readFileSync(themeServicePath, "utf8");
  if (!themeSrc.includes("Opengravity Dark")) {
    themeSrc = themeSrc.replace(
      /(COLOR_THEME_DARK\s*=\s*)['"][^'"]+['"]/,
      `$1'Opengravity Dark'`
    );
    fs.writeFileSync(themeServicePath, themeSrc, "utf8");
    console.log("Patched workbenchThemeService.ts: COLOR_THEME_DARK set to Opengravity Dark.");
  }
}
