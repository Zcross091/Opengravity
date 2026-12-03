import React, { useEffect, useRef } from "react";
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
      {messages.map((msg) => (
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
            {msg.role === "assistant" ? renderFormattedContent(msg.content) : msg.content}
            {msg.isStreaming && !msg.content ? "..." : null}
          </div>
          {msg.error && <div className="og-error-box">{msg.error}</div>}
        </div>
      ))}
      <div ref={bottomRef} />
    </div>
  );
};
