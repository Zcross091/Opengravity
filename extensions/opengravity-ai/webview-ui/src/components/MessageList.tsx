import React, { useEffect, useRef, useState } from "react";
import type { ChatMessageDTO } from "../../../src/shared/protocol";

interface MessageListProps {
  messages: ChatMessageDTO[];
}

function renderFormattedContent(content: string): React.ReactNode {
  const parts = content.split(/```([\w-]*)\n([\s\S]*?)```/g);
  if (parts.length === 1) {
    return content;
  }

  const nodes: React.ReactNode[] = [];
  for (let i = 0; i < parts.length; i += 3) {
    const textPart = parts[i];
    if (textPart) {
      nodes.push(<span key={`t-${i}`}>{textPart}</span>);
    }
    if (i + 2 < parts.length) {
      const lang = parts[i + 1] || "code";
      const code = parts[i + 2];
      nodes.push(
        <div className="og-code-block" key={`c-${i}`}>
          <div className="og-code-header">
            <span>{lang}</span>
            <button
              type="button"
              className="og-icon-btn"
              onClick={() => void navigator.clipboard?.writeText(code)}
            >
              Copy
            </button>
          </div>
          <pre className="og-code-pre">{code}</pre>
        </div>
      );
    }
  }
  return nodes;
}

interface ThinkingAccordionProps {
  id: string;
  reasoning: string;
  isStreaming?: boolean;
}

const ThinkingAccordion: React.FC<ThinkingAccordionProps> = ({ id, reasoning, isStreaming }) => {
  const [isExpanded, setIsExpanded] = useState<boolean>(false);

  return (
    <div className="og-thinking-box">
      <button
        type="button"
        className="og-thinking-header"
        onClick={() => setIsExpanded((prev) => !prev)}
        aria-expanded={isExpanded}
        aria-controls={`thinking-${id}`}
      >
        <span className={`og-thinking-indicator ${isStreaming ? "og-pulse" : ""}`} />
        <span className="og-thinking-label">
          {isStreaming ? "Thinking..." : "Thought process"}
        </span>
        <svg
          className={`og-chevron ${isExpanded ? "og-chevron-open" : ""}`}
          viewBox="0 0 24 24"
          width="14"
          height="14"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <polyline points="6 9 12 15 18 9" />
        </svg>
      </button>
      {isExpanded && (
        <div id={`thinking-${id}`} className="og-thinking-content">
          <pre className="og-thinking-text">{reasoning}</pre>
        </div>
      )}
    </div>
  );
};

export const MessageList: React.FC<MessageListProps> = ({ messages }) => {
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  if (messages.length === 0) {
    return (
      <div className="og-messages">
        <div className="og-empty">
          <h4>Opengravity Agentic Chat</h4>
          <p>
            Ask a question, use <code>@file:</code> or <code>@selection</code> for context, and let
            the agent inspect or edit your workspace.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="og-messages">
      {messages.map((msg) => {
        // Also support parsing <think>...</think> if reasoning was streamed inside content
        let thinkingText = msg.reasoning || "";
        let displayContent = msg.content || "";

        if (!thinkingText && displayContent.includes("<think>")) {
          const thinkMatch = displayContent.match(/<think>([\s\S]*?)(?:<\/think>|$)/);
          if (thinkMatch) {
            thinkingText = thinkMatch[1].trim();
            displayContent = displayContent.replace(/<think>[\s\S]*?(?:<\/think>|$)/, "").trim();
          }
        }

        return (
          <div
            key={msg.id}
            className={`og-msg ${
              msg.role === "user" ? "og-msg-user" : msg.role === "tool" ? "og-msg-tool" : ""
            }`}
          >
            <div className="og-msg-role">
              {msg.role === "tool" ? `Tool: ${msg.toolName ?? "result"}` : msg.role}
            </div>
            <div>
              {msg.role === "assistant" && thinkingText ? (
                <ThinkingAccordion
                  id={msg.id}
                  reasoning={thinkingText}
                  isStreaming={msg.isStreaming && !displayContent}
                />
              ) : null}

              {msg.role === "assistant"
                ? displayContent
                  ? renderFormattedContent(displayContent)
                  : null
                : displayContent}

              {msg.isStreaming && !displayContent && !thinkingText ? (
                <div className="og-streaming-placeholder">
                  <span className="og-thinking-indicator og-pulse" />
                  <span className="og-thinking-subtle">Thinking...</span>
                </div>
              ) : null}
            </div>
            {msg.error && <div className="og-error-box">{msg.error}</div>}
          </div>
        );
      })}
      <div ref={bottomRef} />
    </div>
  );
};
