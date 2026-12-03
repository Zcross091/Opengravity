import * as vscode from "vscode";
import fs from "node:fs";
import path from "node:path";
import {
  DEFAULT_UPDATE_MANIFEST_URL,
  ReleaseManifest,
  compareVersions,
  downloadAndVerifyZip,
  fetchReleaseManifest,
  stageAndLaunchWindowsUpdater,
} from "./UpdateService";

const SKIPPED_UPDATE_TAG_KEY = "opengravity.updates.skippedTag";

export class UpdateController {
  private latestManifest: ReleaseManifest | null = null;

  constructor(
    private readonly context: vscode.ExtensionContext,
    private readonly onUpdateAvailable: (manifest: ReleaseManifest) => void
  ) {}

  getCurrentVersionTag(): string {
    try {
      const productPath = path.join(vscode.env.appRoot, "product.json");
      if (fs.existsSync(productPath)) {
        const product = JSON.parse(fs.readFileSync(productPath, "utf8")) as {
          opengravityTag?: string;
          opengravityVersion?: string;
        };
        if (product.opengravityTag) {
          return product.opengravityTag;
        }
        if (product.opengravityVersion) {
          return `v${product.opengravityVersion}`;
        }
      }
    } catch {
      // Fall back to extension version
    }
    const extVer = String(this.context.extension.packageJSON?.version ?? "0.1.0");
    return `v${extVer}`;
  }

  async checkForUpdates(manual = false): Promise<void> {
    const config = vscode.workspace.getConfiguration("opengravity");
    const manifestUrl = config.get<string>("updates.manifestUrl", DEFAULT_UPDATE_MANIFEST_URL);

    try {
      const allowLocalhost = manifestUrl.startsWith("http://127.0.0.1") || manifestUrl.startsWith("http://localhost");
      const manifest = await fetchReleaseManifest(manifestUrl, allowLocalhost);
      const currentTag = this.getCurrentVersionTag();

      if (compareVersions(currentTag, manifest.tag) <= 0) {
        if (manual) {
          void vscode.window.showInformationMessage(
            `Opengravity IDE is up to date (${currentTag}).`
          );
        }
        return;
      }

      const skippedTag = this.context.globalState.get<string>(SKIPPED_UPDATE_TAG_KEY);
      if (!manual && skippedTag === manifest.tag) {
        return;
      }

      this.latestManifest = manifest;
      this.onUpdateAvailable(manifest);

      const config = vscode.workspace.getConfiguration("opengravity");
      const includeNotes = config.get<boolean>("updates.includeNotes", true);

      // Build update message with optional version notes
      let updateMessage = `Opengravity IDE ${manifest.tag} is available (current: ${currentTag}).`;
      if (includeNotes && manifest.versionNotes) {
        updateMessage += `\n\nWhat's new: ${manifest.versionNotes}`;
      }

      const choice = await vscode.window.showInformationMessage(
        updateMessage,
        "Download & Update",
        "Skip This Version"
      );

      if (choice === "Download & Update") {
        await this.applyLatestUpdate();
      } else if (choice === "Skip This Version") {
        await this.context.globalState.update(SKIPPED_UPDATE_TAG_KEY, manifest.tag);
      }
    } catch (err) {
      if (manual) {
        void vscode.window.showErrorMessage(
          err instanceof Error ? err.message : "Failed to check for updates."
        );
      }
    }
  }

  async applyLatestUpdate(): Promise<void> {
    if (!this.latestManifest) {
      await this.checkForUpdates(true);
      return;
    }

    const manifest = this.latestManifest;
    const isPackagedWin =
      process.platform === "win32" &&
      !process.execPath.toLowerCase().endsWith("electron.exe") &&
      fs.existsSync(path.join(vscode.env.appRoot, "..", "..", "Opengravity.exe"));

    if (!isPackagedWin) {
      const config = vscode.workspace.getConfiguration("opengravity");
      const includeNotes = config.get<boolean>("updates.includeNotes", true);

      let message = `Opengravity IDE ${manifest.tag} is available. Self-update runs on packaged Windows builds; open the release page?`;
      if (includeNotes && manifest.versionNotes) {
        message += `\n\nWhat's new: ${manifest.versionNotes}`;
      }
      const openChoice = await vscode.window.showInformationMessage(
        message,
        "Open Release Page"
      );
      if (openChoice === "Open Release Page") {
        void vscode.env.openExternal(
          vscode.Uri.parse(`https://github.com/Zcross091/Opengravity/releases/tag/${manifest.tag}`)
        );
      }
      return;
    }

    try {
      const zipPath = await vscode.window.withProgress(
        {
          location: vscode.ProgressLocation.Notification,
          title: `Downloading Opengravity IDE ${manifest.tag}...`,
          cancellable: false,
        },
        async (progress) => {
          let lastReported = 0;
          return downloadAndVerifyZip(manifest, (pct) => {
            if (pct > lastReported) {
              progress.report({ increment: pct - lastReported, message: `${pct}%` });
              lastReported = pct;
            }
          });
        }
      );

      const installDir = path.dirname(process.execPath);
      await stageAndLaunchWindowsUpdater({
        zipPath,
        installDir,
        exeName: path.basename(process.execPath),
        pid: process.pid,
      });

      void vscode.window.showInformationMessage(
        `Update ${manifest.tag} verified. Restarting Opengravity IDE...`
      );
      await vscode.commands.executeCommand("workbench.action.quit");
    } catch (err) {
      void vscode.window.showErrorMessage(
        err instanceof Error ? err.message : "Failed to download or apply update."
      );
    }
  }
}
