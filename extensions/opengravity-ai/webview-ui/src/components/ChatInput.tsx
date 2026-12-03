import React, { useState } from "react";
import type { ContextItem } from "../../../src/shared/protocol";

interface ChatInputProps {
  disabled: boolean;
  isStreaming: boolean;
  suggestions: ContextItem[];
  onSearchContext: (query: string) => void;
  onSend: (text: string) => void;
  onStop: () => void;
}

export const ChatInput: React.FC<ChatInputProps> = ({
  disabled,
  isStreaming,
  suggestions,
  onSearchContext,
  onSend,
  onStop,
}) => {
  const [text, setText] = useState("");
  const [showMentions, setShowMentions] = useState(false);

  const handleChange = (val: string) => {
    setText(val);
    const match = val.match(/@([^\s]*)$/);
    if (match) {
      setShowMentions(true);
      onSearchContext(match[1]);
    } else {
      setShowMentions(false);
    }
  };

  const applySuggestion = (item: ContextItem) => {
    const replaced = text.replace(/@([^\s]*)$/, `${item.label.split(" ")[0]} `);
    setText(replaced);
    setShowMentions(false);
  };

  const submit = () => {
    const trimmed = text.trim();
    if (!trimmed || disabled || isStreaming) {
      return;
    }
    onSend(trimmed);
    setText("");
    setShowMentions(false);
  };

  return (
    <div className="og-input-wrap">
      {showMentions && suggestions.length > 0 && (
        <div className="og-suggestions">
          {suggestions.map((item, idx) => (
            <button
              key={`${item.label}-${idx}`}
              type="button"
              className="og-suggestion-item"
              onClick={() => applySuggestion(item)}
            >
              {item.label}
            </button>
          ))}
        </div>
      )}

      <textarea
        className="og-textarea"
        placeholder={
          disabled
            ? "Add your FreeLLM API key to start chatting..."
            : "Ask Opengravity AI... (use @ to attach files)"
        }
        value={text}
        disabled={disabled}
        onChange={(e) => handleChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey) {
            e.preventDefault();
            submit();
          }
        }}
      />

      <div className="og-input-footer">
        <span className="og-hint">Enter to send · Shift+Enter newline · @ for context</span>
        {isStreaming ? (
          <button type="button" className="og-btn-secondary" onClick={onStop}>
            Stop
          </button>
        ) : (
          <button
            type="button"
            className="og-btn-primary"
            disabled={disabled || !text.trim()}
            onClick={submit}
          >
            Send
          </button>
        )}
      </div>
    </div>
  );
};
