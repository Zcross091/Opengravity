import * as vscode from "vscode";
import { FreeLLMAuthService } from "./auth/FreeLLMAuthService";
import { FreeLLMClient } from "./api/FreeLLMClient";
import { ChatViewProvider } from "./webview/ChatViewProvider";
import { UpdateController } from "./updates/UpdateController";

export async function activate(context: vscode.ExtensionContext): Promise<void> {
  const authService = new FreeLLMAuthService(context.secrets, context.globalState, {
    getBaseUrl: () =>
      vscode.workspace
        .getConfiguration("opengravity")
        .get<string>("freellm.baseUrl", "http://127.0.0.1:31415/v1"),
    setBaseUrl: async (url: string) => {
      await vscode.workspace
        .getConfiguration("opengravity")
        .update("freellm.baseUrl", url, vscode.ConfigurationTarget.Global);
    },
    getDefaultModel: () =>
      vscode.workspace.getConfiguration("opengravity").get<string>("freellm.defaultModel", ""),
    setDefaultModel: async (model: string) => {
      await vscode.workspace
        .getConfiguration("opengravity")
        .update("freellm.defaultModel", model, vscode.ConfigurationTarget.Global);
    },
  });

  const client = new FreeLLMClient();
  const chatProvider = new ChatViewProvider(context.extensionUri, authService, client);
  const updateController = new UpdateController(context, (manifest) => {
    chatProvider.notifyUpdateAvailable(manifest.tag, manifest.version);
  });
  chatProvider.setUpdateHandler(() => updateController.applyLatestUpdate());

  context.subscriptions.push(
    vscode.window.registerWebviewViewProvider(ChatViewProvider.viewType, chatProvider, {
      webviewOptions: { retainContextWhenHidden: true },
    })
  );

  context.subscriptions.push(
    vscode.commands.registerCommand("opengravity-ai.focusChat", async () => {
      await vscode.commands.executeCommand("opengravity-ai.chatView.focus");
    }),
    vscode.commands.registerCommand("opengravity-ai.configureFreeLLMKey", async () => {
      await vscode.commands.executeCommand("opengravity-ai.chatView.focus");
      chatProvider.openKeyModal();
    }),
    vscode.commands.registerCommand("opengravity-ai.clearFreeLLMKey", async () => {
      await authService.clearApiKey();
      await authService.setOnboardingSkipped(false);
      void vscode.window.showInformationMessage("FreeLLM API key cleared from secure storage.");
      await vscode.commands.executeCommand("opengravity-ai.chatView.focus");
      chatProvider.openKeyModal();
    }),
    vscode.commands.registerCommand("opengravity-ai.checkForUpdates", async () => {
      await updateController.checkForUpdates(true);
    })
  );

  const autoCheckUpdates = vscode.workspace
    .getConfiguration("opengravity")
    .get<boolean>("updates.autoCheck", true);
  if (autoCheckUpdates) {
    const timer = setTimeout(() => {
      void updateController.checkForUpdates(false);
    }, 5000);
    context.subscriptions.push({ dispose: () => clearTimeout(timer) });
  }

  // On first launch (when no FreeLLM API key is stored and onboarding was not skipped),
  // ensure the right-side Agentic AI Chat view is focused so the key popup is immediately visible.
  const existingKey = await authService.getApiKey();
  if (!existingKey && !authService.isOnboardingSkipped()) {
    void vscode.commands.executeCommand("opengravity-ai.chatView.focus");
  }
}

export function deactivate(): void {}
