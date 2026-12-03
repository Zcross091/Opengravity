import React, { useEffect, useState } from "react";
import type {
  ChatMessageDTO,
  ContextItem,
  ExtensionToWebviewMessage,
  FreeLLMModel,
  PendingToolApproval,
} from "../../src/shared/protocol";
import { postToExtension } from "./vscodeApi";
import { ApiKeyModal } from "./components/ApiKeyModal";
import { MessageList } from "./components/MessageList";
import { ToolApprovalCard } from "./components/ToolApprovalCard";
import { ChatInput } from "./components/ChatInput";

export const App: React.FC = () => {
  const [hasApiKey, setHasApiKey] = useState(false);
  const [showKeyModal, setShowKeyModal] = useState(false);
  const [baseUrl, setBaseUrl] = useState("http://127.0.0.1:31415/v1");
  const [models, setModels] = useState<FreeLLMModel[]>([]);
  const [selectedModel, setSelectedModel] = useState("");
  const [isSavingKey, setIsSavingKey] = useState(false);
  const [keyError, setKeyError] = useState<string | undefined>();

  const [messages, setMessages] = useState<ChatMessageDTO[]>([]);
  const [pendingApprovals, setPendingApprovals] = useState<PendingToolApproval[]>([]);
  const [suggestions, setSuggestions] = useState<ContextItem[]>([]);
  const [availableUpdate, setAvailableUpdate] = useState<{ tag: string; version: string } | null>(
    null
  );

  useEffect(() => {
    const onMessage = (event: MessageEvent<ExtensionToWebviewMessage>) => {
      const msg = event.data;
      switch (msg.type) {
        case "initState":
          setHasApiKey(msg.hasApiKey);
          setBaseUrl(msg.baseUrl);
          setModels(msg.models);
          setSelectedModel(msg.selectedModel);
          setShowKeyModal(msg.openModalOnLoad);
          break;

        case "openKeyModal":
          setKeyError(undefined);
          setShowKeyModal(true);
          break;

        case "keyValidationResult":
          setIsSavingKey(false);
          if (msg.success) {
            setHasApiKey(true);
            setShowKeyModal(false);
            setKeyError(undefined);
            if (msg.baseUrl) {
              setBaseUrl(msg.baseUrl);
            }
            if (msg.models) {
              setModels(msg.models);
              if (msg.models.length > 0) {
                setSelectedModel((prev) => prev || msg.models![0].id);
              }
            }
          } else {
            setKeyError(msg.error ?? "Failed to validate FreeLLM API key.");
          }
          break;

        case "modelsUpdated":
          setModels(msg.models);
          setSelectedModel(msg.selectedModel);
          break;

        case "chatMessageAdded":
          setMessages((prev) => [...prev, msg.message]);
          break;

        case "chatStreamDelta":
          setMessages((prev) =>
            prev.map((m) =>
              m.id === msg.messageId ? { ...m, content: m.content + msg.delta } : m
            )
          );
          break;

        case "chatReasoningDelta":
          setMessages((prev) =>
            prev.map((m) =>
              m.id === msg.messageId ? { ...m, reasoning: (m.reasoning || "") + msg.delta } : m
            )
          );
          break;

        case "chatStreamDone":
          setMessages((prev) =>
            prev.map((m) =>
              m.id === msg.messageId ? { ...m, isStreaming: false, error: msg.error } : m
            )
          );
          break;

        case "toolApprovalRequest":
          setPendingApprovals((prev) => [...prev, msg.approval]);
          break;

        case "toolApprovalResolved":
          setPendingApprovals((prev) => prev.filter((a) => a.requestId !== msg.requestId));
          break;

        case "contextSuggestions":
          setSuggestions(msg.items);
          break;

        case "updateAvailable":
          setAvailableUpdate({ tag: msg.tag, version: msg.version });
          break;
      }
    };

    window.addEventListener("message", onMessage);
    postToExtension({ type: "webviewReady" });
    return () => window.removeEventListener("message", onMessage);
  }, []);

  const isStreaming = messages.some((m) => m.isStreaming);

  return (
    <div className="og-shell">
      <header className="og-header">
        <div className="og-brand">
          <span className="og-dot" />
          <span>Opengravity AI</span>
        </div>

        <div className="og-header-actions">
          <select
            className="og-select"
            aria-label="Model"
            value={selectedModel}
            onChange={(e) => {
              setSelectedModel(e.target.value);
              postToExtension({ type: "selectModel", modelId: e.target.value });
            }}
          >
            {models.length === 0 ? (
              <option value="">No models</option>
            ) : (
              models.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.id}
                </option>
              ))
            )}
          </select>

          <button
            type="button"
            className="og-icon-btn"
            title="New Chat"
            onClick={() => {
              setMessages([]);
              postToExtension({ type: "newChat" });
            }}
          >
            New
          </button>

          <button
            type="button"
            className="og-icon-btn"
            title="Configure FreeLLM API Key"
            onClick={() => {
              setKeyError(undefined);
              setShowKeyModal(true);
            }}
          >
            Key
          </button>

          {availableUpdate && (
            <button
              type="button"
              className="og-update-pill"
              title={`Update to ${availableUpdate.tag}`}
              onClick={() => postToExtension({ type: "installUpdate" })}
            >
              Update
            </button>
          )}
        </div>
      </header>

      {!hasApiKey && !showKeyModal && (
        <div className="og-banner">
          <span>FreeLLM API key not configured.</span>
          <button
            type="button"
            className="og-banner-btn"
            onClick={() => {
              setKeyError(undefined);
              setShowKeyModal(true);
            }}
          >
            Add API Key
          </button>
        </div>
      )}

      <MessageList messages={messages} />

      {pendingApprovals.map((approval) => (
        <ToolApprovalCard
          key={approval.requestId}
          approval={approval}
          onDecision={(requestId, approved) =>
            postToExtension({ type: "resolveToolApproval", requestId, approved })
          }
        />
      ))}

      <ChatInput
        disabled={!hasApiKey}
        isStreaming={isStreaming}
        suggestions={suggestions}
        onSearchContext={(query) => postToExtension({ type: "searchContext", query })}
        onSend={(text) => postToExtension({ type: "sendPrompt", text, modelId: selectedModel })}
        onStop={() => postToExtension({ type: "stopGeneration" })}
      />

      {showKeyModal && (
        <ApiKeyModal
          initialBaseUrl={baseUrl}
          isSaving={isSavingKey}
          error={keyError}
          onSave={(apiKey, nextBaseUrl) => {
            setIsSavingKey(true);
            setKeyError(undefined);
            postToExtension({ type: "saveFreeLLMConfig", apiKey, baseUrl: nextBaseUrl });
          }}
          onSkip={() => {
            setShowKeyModal(false);
            postToExtension({ type: "skipOnboarding" });
          }}
        />
      )}
    </div>
  );
};
