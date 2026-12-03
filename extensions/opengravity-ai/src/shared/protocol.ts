export interface FreeLLMModel {
  id: string;
  owned_by?: string;
}

export interface ChatMessageDTO {
  id: string;
  role: "user" | "assistant" | "tool";
  content: string;
  reasoning?: string;
  toolName?: string;
  toolCallId?: string;
  isStreaming?: boolean;
  error?: string;
}

export interface PendingToolApproval {
  requestId: string;
  toolName: string;
  summary: string;
  diffPreview?: {
    filePath: string;
    before: string;
    after: string;
  };
  command?: string;
}

export interface ContextItem {
  type: "file" | "folder" | "selection";
  label: string;
  path?: string;
}

export type ExtensionToWebviewMessage =
  | {
      type: "initState";
      hasApiKey: boolean;
      onboardingSkipped: boolean;
      baseUrl: string;
      models: FreeLLMModel[];
      selectedModel: string;
      openModalOnLoad: boolean;
    }
  | {
      type: "keyValidationResult";
      success: boolean;
      error?: string;
      models?: FreeLLMModel[];
      baseUrl?: string;
    }
  | {
      type: "modelsUpdated";
      models: FreeLLMModel[];
      selectedModel: string;
    }
  | {
      type: "openKeyModal";
    }
  | {
      type: "chatMessageAdded";
      message: ChatMessageDTO;
    }
  | {
      type: "chatStreamDelta";
      messageId: string;
      delta: string;
    }
  | {
      type: "chatReasoningDelta";
      messageId: string;
      delta: string;
    }
  | {
      type: "chatStreamDone";
      messageId: string;
      error?: string;
    }
  | {
      type: "toolApprovalRequest";
      approval: PendingToolApproval;
    }
  | {
      type: "toolApprovalResolved";
      requestId: string;
      approved: boolean;
    }
  | {
      type: "contextSuggestions";
      items: ContextItem[];
    }
  | {
      type: "updateAvailable";
      tag: string;
      version: string;
    };

export type WebviewToExtensionMessage =
  | { type: "webviewReady" }
  | { type: "saveFreeLLMConfig"; apiKey: string; baseUrl: string }
  | { type: "skipOnboarding" }
  | { type: "clearFreeLLMConfig" }
  | { type: "selectModel"; modelId: string }
  | { type: "refreshModels" }
  | { type: "sendPrompt"; text: string; modelId: string }
  | { type: "stopGeneration" }
  | { type: "newChat" }
  | { type: "resolveToolApproval"; requestId: string; approved: boolean }
  | { type: "searchContext"; query: string }
  | { type: "installUpdate" };