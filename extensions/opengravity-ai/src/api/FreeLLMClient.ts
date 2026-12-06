import { FreeLLMModel } from "../shared/protocol";

export interface OpenAIToolDefinition {
  type: "function";
  function: {
    name: string;
    description: string;
    parameters: Record<string, unknown>;
  };
}

export interface OpenAIToolCall {
  id: string;
  type: "function";
  function: {
    name: string;
    arguments: string;
  };
}

export type OpenAIMessage =
  | { role: "system" | "user"; content: string }
  | { role: "assistant"; content: string | null; tool_calls?: OpenAIToolCall[] }
  | { role: "tool"; tool_call_id: string; content: string };

export interface StreamCallbacks {
  onDelta: (text: string) => void;
  onReasoningDelta?: (text: string) => void;
}

export interface ChatCompletionResult {
  content: string;
  reasoning: string;
  toolCalls: OpenAIToolCall[];
}

/**
 * OpenAI-compatible HTTP & SSE streaming client for the local FreeLLM API server.
 */
export class FreeLLMClient {
  /**
   * Validates the API key & server reachability by querying GET /models.
   */
  async validateAndListModels(
    baseUrl: string,
    apiKey: string,
    timeoutMs = 10000
  ): Promise<FreeLLMModel[]> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const response = await fetch(`${baseUrl}/models`, {
        method: "GET",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          Accept: "application/json",
        },
        signal: controller.signal,
      });

      if (response.status === 401 || response.status === 403) {
        throw new Error("Invalid FreeLLM API key (authentication rejected).");
      }

      if (!response.ok) {
        const text = await response.text().catch(() => "");
        throw new Error(
          `FreeLLM API returned HTTP ${response.status}${text ? `: ${text.slice(0, 160)}` : ""}`
        );
      }

      const payload = (await response.json()) as { data?: FreeLLMModel[] };
      if (!payload || !Array.isArray(payload.data)) {
        throw new Error("Unexpected /v1/models response format from FreeLLM API.");
      }

      return payload.data.map((m) => ({
        id: String(m.id),
        owned_by: m.owned_by,
      }));
    } catch (err) {
      if (err instanceof Error && err.name === "AbortError") {
        throw new Error(`Timed out connecting to FreeLLM API at ${baseUrl}.`);
      }
      if (err instanceof TypeError || (err instanceof Error && /ECONNREFUSED|fetch failed/i.test(err.message))) {
        throw new Error(
          `Could not reach FreeLLM API at ${baseUrl}. Make sure the FreeLLM API app is running.`
        );
      }
      throw err;
    } finally {
      clearTimeout(timer);
    }
  }

  /**
   * Streams a chat completion from POST /chat/completions and accumulates text + tool_calls.
   */
  async streamChatCompletion(
    params: {
      baseUrl: string;
      apiKey: string;
      model: string;
      messages: OpenAIMessage[];
      tools?: OpenAIToolDefinition[];
    },
    callbacks: StreamCallbacks,
    signal?: AbortSignal
  ): Promise<ChatCompletionResult> {
    const response = await fetch(`${params.baseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${params.apiKey}`,
        "Content-Type": "application/json",
        Accept: "text/event-stream",
      },
      body: JSON.stringify({
        model: params.model,
        messages: params.messages,
        tools: params.tools && params.tools.length > 0 ? params.tools : undefined,
        stream: true,
      }),
      signal,
    });

    if (!response.ok) {
      const bodyText = await response.text().catch(() => "");
      if (response.status === 401 || response.status === 403) {
        throw new Error("FreeLLM API key is invalid or expired (401).");
      }
      throw new Error(
        `FreeLLM chat request failed (HTTP ${response.status})${bodyText ? `: ${bodyText.slice(0, 200)}` : ""}`
      );
    }

    if (!response.body) {
      throw new Error("FreeLLM API returned an empty response body.");
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder("utf-8");
    let buffer = "";
    let fullContent = "";
    let fullReasoning = "";
    const toolCallMap = new Map<number, OpenAIToolCall>();

    const processLine = (rawLine: string) => {
      const line = rawLine.trim();
      if (!line || !line.startsWith("data:")) {
        return;
      }
      const dataStr = line.slice(5).trim();
      if (dataStr === "[DONE]") {
        return;
      }

      let chunk: {
        choices?: Array<{
          delta?: {
            content?: string | null;
            tool_calls?: Array<{
              index: number;
              id?: string;
              type?: "function";
              function?: { name?: string; arguments?: string };
            }>;
          };
        }>;
      };
      try {
        chunk = JSON.parse(dataStr);
      } catch {
        return;
      }

      const delta = chunk.choices?.[0]?.delta;
      if (!delta) {
        return;
      }

      if (typeof delta.content === "string" && delta.content.length > 0) {
        fullContent += delta.content;
        callbacks.onDelta(delta.content);
      }

      // Capture reasoning_content (DeepSeek R1, Qwen QwQ, etc.) or reasoning
      const reasoningDelta =
        (delta as any).reasoning_content ?? (delta as any).reasoning;
      if (typeof reasoningDelta === "string" && reasoningDelta.length > 0) {
        fullReasoning += reasoningDelta;
        callbacks.onReasoningDelta?.(reasoningDelta);
      }

      if (Array.isArray(delta.tool_calls)) {
        for (const tc of delta.tool_calls) {
          const existing = toolCallMap.get(tc.index) ?? {
            id: tc.id ?? `call_${tc.index}`,
            type: "function",
            function: { name: "", arguments: "" },
          };
          if (tc.id) {
            existing.id = tc.id;
          }
          if (tc.function?.name) {
            existing.function.name += tc.function.name;
          }
          if (tc.function?.arguments) {
            existing.function.arguments += tc.function.arguments;
          }
          toolCallMap.set(tc.index, existing);
        }
      }
    };

    try {
      while (true) {
        const { value, done } = await reader.read();
        if (done) {
          break;
        }
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split(/\r?\n/);
        buffer = lines.pop() ?? "";
        for (const line of lines) {
          processLine(line);
        }
      }
    } finally {
      // Flush any remaining partial line — on a clean end it holds the last
      // event, and on abort/error it preserves partial content for the UI.
      if (buffer.trim()) {
        processLine(buffer);
      }
    }

    const toolCalls = Array.from(toolCallMap.entries())
      .sort(([a], [b]) => a - b)
      .map(([, call]) => call);

    return { content: fullContent, reasoning: fullReasoning, toolCalls };
  }
}
