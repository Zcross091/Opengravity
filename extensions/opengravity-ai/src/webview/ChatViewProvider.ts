import * as vscode from "vscode";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { FreeLLMAuthService } from "../auth/FreeLLMAuthService";
import { FreeLLMClient } from "../api/FreeLLMClient";
import { AgentOrchestrator } from "../agent/AgentOrchestrator";
import { WorkspaceTools } from "../agent/WorkspaceTools";
import { ContextResolver } from "../agent/ContextResolver";
import {
  ExtensionToWebviewMessage,
  FreeLLMModel,
  PendingToolApproval,
  WebviewToExtensionMessage,
} from "../shared/protocol";

export class ChatViewProvider implements vscode.WebviewViewProvider {
  public static readonly viewType = "opengravity-ai.chatView";

  private view?: vscode.WebviewView;
  private cachedModels: FreeLLMModel[] = [];
  private availableUpdate: { tag: string; version: string } | null = null;
  private onInstallUpdate?: () => Promise<void>;
  private orchestrator: AgentOrchestrator;
  private readonly contextResolver = new ContextResolver();
  private readonly pendingApprovals = new Map<string, (approved: boolean) => void>();

  constructor(
    private readonly extensionUri: vscode.Uri,
    private readonly authService: FreeLLMAuthService,
    private readonly client: FreeLLMClient
  ) {
    const autoApproveReads = vscode.workspace
      .getConfiguration("opengravity")
      .get<boolean>("agent.autoApproveReads", true);

    this.orchestrator = new AgentOrchestrator(
      this.client,
      () => {
        const activeRoot = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
        return activeRoot ? new WorkspaceTools(activeRoot) : null;
      },
      {
        onMessageAdded: (message) => this.post({ type: "chatMessageAdded", message }),
        onStreamDelta: (messageId, delta) =>
          this.post({ type: "chatStreamDelta", messageId, delta }),
        onReasoningDelta: (messageId, delta) =>
          this.post({ type: "chatReasoningDelta", messageId, delta }),
        onStreamDone: (messageId, error) =>
          this.post({ type: "chatStreamDone", messageId, error }),
        requestApproval: (approval) => this.awaitUserApproval(approval),
      },
      autoApproveReads
    );
  }

  public resolveWebviewView(webviewView: vscode.WebviewView): void {
    this.view = webviewView;
    webviewView.webview.options = {
      enableScripts: true,
      localResourceRoots: [vscode.Uri.joinPath(this.extensionUri, "webview-ui", "dist")],
    };

    webviewView.webview.html = this.getHtmlForWebview(webviewView.webview);

    webviewView.webview.onDidReceiveMessage((msg: WebviewToExtensionMessage) => {
      void this.handleMessage(msg);
    });

    webviewView.onDidDispose(() => {
      this.view = undefined;
      this.clearPendingApprovals();
    });
  }

  public openKeyModal(): void {
    this.post({ type: "openKeyModal" });
  }

  public setUpdateHandler(handler: () => Promise<void>): void {
    this.onInstallUpdate = handler;
  }

  public notifyUpdateAvailable(tag: string, version: string): void {
    this.availableUpdate = { tag, version };
    this.post({ type: "updateAvailable", tag, version });
  }

  private post(message: ExtensionToWebviewMessage): void {
    void this.view?.webview.postMessage(message);
  }

  private awaitUserApproval(approval: PendingToolApproval): Promise<boolean> {
    this.post({ type: "toolApprovalRequest", approval });
    return new Promise<boolean>((resolve) => {
      this.pendingApprovals.set(approval.requestId, resolve);
    });
  }

  private clearPendingApprovals(): void {
    for (const resolve of this.pendingApprovals.values()) {
      resolve(false);
    }
    this.pendingApprovals.clear();
  }

  private async handleMessage(msg: WebviewToExtensionMessage): Promise<void> {
    switch (msg.type) {
      case "webviewReady":
        await this.sendInitState();
        break;

      case "saveFreeLLMConfig":
        await this.handleSaveConfig(msg.apiKey, msg.baseUrl);
        break;

      case "skipOnboarding":
        await this.authService.setOnboardingSkipped(true);
        break;

      case "clearFreeLLMConfig":
        await this.authService.clearApiKey();
        this.cachedModels = [];
        await this.sendInitState();
        break;

      case "selectModel":
        await this.authService.setDefaultModel(msg.modelId);
        break;

      case "refreshModels":
        await this.refreshModels();
        break;

      case "newChat":
        this.orchestrator.reset();
        this.clearPendingApprovals();
        break;

      case "stopGeneration":
        this.orchestrator.stop();
        break;

      case "resolveToolApproval": {
        const resolver = this.pendingApprovals.get(msg.requestId);
        if (resolver) {
          this.pendingApprovals.delete(msg.requestId);
          resolver(msg.approved);
          this.post({
            type: "toolApprovalResolved",
            requestId: msg.requestId,
            approved: msg.approved,
          });
        }
        break;
      }

      case "searchContext": {
        const items = await this.contextResolver.searchSuggestions(msg.query);
        this.post({ type: "contextSuggestions", items });
        break;
      }

      case "sendPrompt":
        await this.handleSendPrompt(msg.text, msg.modelId);
        break;

      case "installUpdate":
        await this.onInstallUpdate?.();
        break;
    }
  }

  private async sendInitState(): Promise<void> {
    const apiKey = await this.authService.getApiKey();
    const baseUrl = this.authService.getBaseUrl();
    const skipped = this.authService.isOnboardingSkipped();

    if (apiKey && this.cachedModels.length === 0) {
      try {
        this.cachedModels = await this.client.validateAndListModels(baseUrl, apiKey);
      } catch {
        // Keep empty if local FreeLLM server is currently offline
      }
    }

    const savedDefault = this.authService.getDefaultModel();
    const selectedModel =
      this.cachedModels.find((m) => m.id === savedDefault)?.id ??
      this.cachedModels[0]?.id ??
      savedDefault ??
      "";

    this.post({
      type: "initState",
      hasApiKey: Boolean(apiKey),
      onboardingSkipped: skipped,
      baseUrl,
      models: this.cachedModels,
      selectedModel,
      openModalOnLoad: !apiKey && !skipped,
    });

    if (this.availableUpdate) {
      this.post({
        type: "updateAvailable",
        tag: this.availableUpdate.tag,
        version: this.availableUpdate.version,
      });
    }
  }

  private async handleSaveConfig(apiKey: string, rawBaseUrl: string): Promise<void> {
    try {
      const normalizedUrl = await this.authService.setBaseUrl(rawBaseUrl);
      const trimmedKey = apiKey.trim();
      if (!trimmedKey) {
        throw new Error("Please enter your FreeLLM API key.");
      }

      const models = await this.client.validateAndListModels(normalizedUrl, trimmedKey);
      await this.authService.setApiKey(trimmedKey);
      this.cachedModels = models;

      if (models.length > 0 && !this.authService.getDefaultModel()) {
        await this.authService.setDefaultModel(models[0].id);
      }

      this.post({
        type: "keyValidationResult",
        success: true,
        models,
        baseUrl: normalizedUrl,
      });
    } catch (err) {
      this.post({
        type: "keyValidationResult",
        success: false,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  private async refreshModels(): Promise<void> {
    const apiKey = await this.authService.getApiKey();
    const baseUrl = this.authService.getBaseUrl();
    if (!apiKey) {
      this.post({ type: "openKeyModal" });
      return;
    }

    try {
      this.cachedModels = await this.client.validateAndListModels(baseUrl, apiKey);
      const current = this.authService.getDefaultModel();
      const selectedModel =
        this.cachedModels.find((m) => m.id === current)?.id ?? this.cachedModels[0]?.id ?? "";
      this.post({
        type: "modelsUpdated",
        models: this.cachedModels,
        selectedModel,
      });
    } catch (err) {
      void vscode.window.showErrorMessage(
        err instanceof Error ? err.message : "Failed to refresh FreeLLM models."
      );
    }
  }

  private async handleSendPrompt(text: string, modelId: string): Promise<void> {
    const apiKey = await this.authService.getApiKey();
    if (!apiKey) {
      this.post({ type: "openKeyModal" });
      return;
    }

    const baseUrl = this.authService.getBaseUrl();
    const model = modelId || this.cachedModels[0]?.id;
    if (!model) {
      void vscode.window.showWarningMessage(
        "No FreeLLM model selected. Make sure FreeLLM API is running and refresh models."
      );
      return;
    }

    if (modelId && modelId !== this.authService.getDefaultModel()) {
      await this.authService.setDefaultModel(modelId);
    }

    const workspaceRoot = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
    const resolvedPrompt = await this.contextResolver.resolveMentions(text, workspaceRoot);

    await this.orchestrator.runPrompt({
      baseUrl,
      apiKey,
      model,
      displayPrompt: text,
      resolvedPrompt,
    });
  }

  private getHtmlForWebview(webview: vscode.Webview): string {
    const distDir = path.join(this.extensionUri.fsPath, "webview-ui", "dist");
    const indexPath = path.join(distDir, "index.html");
    const nonce = crypto.randomBytes(16).toString("base64");

    if (!fs.existsSync(indexPath)) {
      return `<!DOCTYPE html>
<html lang="en">
<body style="font-family: sans-serif; color: #e2e8f0; background: #0e131d; padding: 16px;">
  <h3>Opengravity AI Webview not built</h3>
  <p>Run <code>npm run build:extensions</code> to build the chat UI.</p>
</body>
</html>`;
    }

    const scriptUri = webview.asWebviewUri(
      vscode.Uri.joinPath(this.extensionUri, "webview-ui", "dist", "assets", "index.js")
    );
    const styleUri = webview.asWebviewUri(
      vscode.Uri.joinPath(this.extensionUri, "webview-ui", "dist", "assets", "index.css")
    );

    const csp = [
      "default-src 'none'",
      `style-src ${webview.cspSource} 'unsafe-inline'`,
      `script-src 'nonce-${nonce}'`,
      "font-src data:",
      "img-src data: https:",
    ].join("; ");

    return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta http-equiv="Content-Security-Policy" content="${csp}" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <link rel="stylesheet" href="${styleUri}" />
  <title>Opengravity AI</title>
</head>
<body>
  <div id="root"></div>
  <script nonce="${nonce}" type="module" src="${scriptUri}"></script>
</body>
</html>`;
  }
}
