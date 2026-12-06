import crypto from "node:crypto";
import { FreeLLMClient, OpenAIMessage } from "../api/FreeLLMClient";
import { ChatMessageDTO, PendingToolApproval } from "../shared/protocol";
import {
  AGENT_TOOL_DEFINITIONS,
  WorkspaceTools,
  isMutatingTool,
} from "./WorkspaceTools";

const SYSTEM_PROMPT = `You are Opengravity AI, an expert agentic coding assistant inside Opengravity IDE.
You have access to workspace tools (read_file, write_file, edit_file, list_dir, create_dir, search_files, run_command).
You are strictly scoped to the currently open workspace folder. Only read, create, or edit files and folders inside this project using relative paths.
Use read-only tools to inspect the codebase before proposing edits. Keep explanations concise and accurate.`;

const MAX_AGENT_TURNS = 10;

export interface OrchestratorSink {
  onMessageAdded(message: ChatMessageDTO): void;
  onStreamDelta(messageId: string, delta: string): void;
  onReasoningDelta(messageId: string, delta: string): void;
  onStreamDone(messageId: string, error?: string): void;
  requestApproval(approval: PendingToolApproval): Promise<boolean>;
}

export class AgentOrchestrator {
  private history: OpenAIMessage[] = [{ role: "system", content: SYSTEM_PROMPT }];
  private activeAbortController: AbortController | null = null;

  constructor(
    private readonly client: FreeLLMClient,
    private readonly getTools: () => WorkspaceTools | null,
    private readonly sink: OrchestratorSink,
    private readonly autoApproveReads = true
  ) {}

  reset(): void {
    this.stop();
    this.history = [{ role: "system", content: SYSTEM_PROMPT }];
  }

  stop(): void {
    if (this.activeAbortController) {
      this.activeAbortController.abort();
      this.activeAbortController = null;
    }
  }

  async runPrompt(params: {
    baseUrl: string;
    apiKey: string;
    model: string;
    displayPrompt: string;
    resolvedPrompt: string;
  }): Promise<void> {
    this.stop();
    const controller = new AbortController();
    this.activeAbortController = controller;

    this.sink.onMessageAdded({
      id: crypto.randomUUID(),
      role: "user",
      content: params.displayPrompt,
    });
    this.history.push({ role: "user", content: params.resolvedPrompt });

    try {
      for (let turn = 0; turn < MAX_AGENT_TURNS; turn++) {
        if (controller.signal.aborted) {
          break;
        }

        const assistantMsgId = crypto.randomUUID();
        this.sink.onMessageAdded({
          id: assistantMsgId,
          role: "assistant",
          content: "",
          reasoning: "",
          isStreaming: true,
        });

        const tools = this.getTools();
        let result;
        try {
          result = await this.client.streamChatCompletion(
            {
              baseUrl: params.baseUrl,
              apiKey: params.apiKey,
              model: params.model,
              messages: this.history,
              tools: tools ? AGENT_TOOL_DEFINITIONS : undefined,
            },
            {
              onDelta: (delta) => this.sink.onStreamDelta(assistantMsgId, delta),
              onReasoningDelta: (delta) => this.sink.onReasoningDelta(assistantMsgId, delta),
            },
            controller.signal
          );
          this.sink.onStreamDone(assistantMsgId);
        } catch (err) {
          const msg =
            err instanceof Error && err.name === "AbortError"
              ? "Generation stopped."
              : err instanceof Error
              ? err.message
              : String(err);
          this.sink.onStreamDone(assistantMsgId, msg);
          break;
        }

        this.history.push({
          role: "assistant",
          content: result.content || null,
          tool_calls: result.toolCalls.length > 0 ? result.toolCalls : undefined,
        });

        if (result.toolCalls.length === 0 || !tools) {
          break;
        }

        for (const call of result.toolCalls) {
          if (controller.signal.aborted) {
            break;
          }

          let args: Record<string, unknown> = {};
          try {
            args = call.function.arguments ? JSON.parse(call.function.arguments) : {};
          } catch {
            const errResult = `Invalid JSON arguments for tool ${call.function.name}.`;
            // Replace the assistant message in history to remove all tool_calls,
            // preventing stray tool_call_ids that the model can't retry.
            this.history[this.history.length - 1] = {
              role: "assistant",
              content: result.content || null,
            };
            this.history.push({ role: "tool", tool_call_id: call.id, content: errResult });
            this.sink.onMessageAdded({
              id: crypto.randomUUID(),
              role: "tool",
              toolName: call.function.name,
              toolCallId: call.id,
              content: errResult,
            });
            continue;
          }

          let output: string;
          try {
            if (controller.signal.aborted) {
              output = "Tool execution aborted.";
            } else {
              const needsApproval = isMutatingTool(call.function.name) || !this.autoApproveReads;
              if (needsApproval) {
                const requestId = crypto.randomUUID();
                const preview = await tools.buildApprovalPreview(
                  requestId,
                  call.function.name,
                  args
                );
                const approved = await this.sink.requestApproval(preview);
                if (!approved) {
                  output = `User rejected ${call.function.name}.`;
                  this.history.push({ role: "tool", tool_call_id: call.id, content: output });
                  this.sink.onMessageAdded({
                    id: crypto.randomUUID(),
                    role: "tool",
                    toolName: call.function.name,
                    toolCallId: call.id,
                    content: output,
                  });
                  continue;
                }
              }

              output = await tools.execute(call.function.name, args);
            }
          } catch (err) {
            output = `Tool error (${call.function.name}): ${
              err instanceof Error ? err.message : String(err)
            }`;
          }

          this.history.push({ role: "tool", tool_call_id: call.id, content: output });
          this.sink.onMessageAdded({
            id: crypto.randomUUID(),
            role: "tool",
            toolName: call.function.name,
            toolCallId: call.id,
            content: output,
          });
        }
      }
    } finally {
      if (this.activeAbortController === controller) {
        this.activeAbortController = null;
      }
    }
  }
}
