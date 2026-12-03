import React, { useState } from "react";

interface ApiKeyModalProps {
  initialBaseUrl: string;
  isSaving: boolean;
  error?: string;
  onSave: (apiKey: string, baseUrl: string) => void;
  onSkip: () => void;
}

export const ApiKeyModal: React.FC<ApiKeyModalProps> = ({
  initialBaseUrl,
  isSaving,
  error,
  onSave,
  onSkip,
}) => {
  const [apiKey, setApiKey] = useState("");
  const [baseUrl, setBaseUrl] = useState(initialBaseUrl || "http://127.0.0.1:31415/v1");
  const [showKey, setShowKey] = useState(false);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSave(apiKey, baseUrl);
  };

  return (
    <div className="og-modal-backdrop" role="dialog" aria-modal="true" aria-label="Connect FreeLLM API">
      <form className="og-modal-card" onSubmit={handleSubmit}>
        <h3 className="og-modal-title">Connect FreeLLM API</h3>
        <p className="og-modal-sub">
          Enter your unified API key from the FreeLLM API app to power Opengravity&apos;s Agentic AI Chat.
          Your key is encrypted in your OS keychain.
        </p>

        <div className="og-field">
          <label className="og-label" htmlFor="freellm-api-key">
            FreeLLM Unified API Key
          </label>
          <div className="og-input-row">
            <input
              id="freellm-api-key"
              className="og-input"
              type={showKey ? "text" : "password"}
              placeholder="freellmapi-..."
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
              autoFocus
            />
            <button
              type="button"
              className="og-icon-btn"
              onClick={() => setShowKey((prev) => !prev)}
            >
              {showKey ? "Hide" : "Show"}
            </button>
          </div>
        </div>

        <div className="og-field">
          <label className="og-label" htmlFor="freellm-base-url">
            FreeLLM OpenAI Base URL
          </label>
          <input
            id="freellm-base-url"
            className="og-input"
            type="text"
            value={baseUrl}
            onChange={(e) => setBaseUrl(e.target.value)}
          />
        </div>

        {error && <div className="og-error-box">{error}</div>}

        <div className="og-modal-actions">
          <button type="button" className="og-btn-secondary" onClick={onSkip} disabled={isSaving}>
            Skip for now
          </button>
          <button
            type="submit"
            className="og-btn-primary"
            disabled={isSaving || !apiKey.trim()}
          >
            {isSaving ? "Validating..." : "Connect & Save"}
          </button>
        </div>
      </form>
    </div>
  );
};
