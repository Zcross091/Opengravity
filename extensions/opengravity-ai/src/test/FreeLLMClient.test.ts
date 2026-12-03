import http from "node:http";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { FreeLLMClient } from "../api/FreeLLMClient";

describe("FreeLLMClient", () => {
  let server: http.Server;
  let baseUrl: string;

  beforeAll(async () => {
    server = http.createServer((req, res) => {
      const auth = req.headers.authorization;
      if (auth !== "Bearer freellmapi-valid") {
        res.writeHead(401, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: "unauthorized" }));
        return;
      }

      if (req.url === "/v1/models" && req.method === "GET") {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify({
            data: [
              { id: "auto", owned_by: "freellmapi" },
              { id: "llama-3.3-70b", owned_by: "groq" },
            ],
          })
        );
        return;
      }

      if (req.url === "/v1/chat/completions" && req.method === "POST") {
        res.writeHead(200, {
          "Content-Type": "text/event-stream",
          "Cache-Control": "no-cache",
        });
        res.write(
          `data: ${JSON.stringify({ choices: [{ delta: { content: "Hello " } }] })}\n\n`
        );
        res.write(
          `data: ${JSON.stringify({
            choices: [
              {
                delta: {
                  content: "world!",
                  tool_calls: [
                    {
                      index: 0,
                      id: "call_1",
                      type: "function",
                      function: { name: "read_file", arguments: '{"path":' },
                    },
                  ],
                },
              },
            ],
          })}\n\n`
        );
        res.write(
          `data: ${JSON.stringify({
            choices: [
              {
                delta: {
                  tool_calls: [
                    {
                      index: 0,
                      function: { arguments: '"README.md"}' },
                    },
                  ],
                },
              },
            ],
          })}\n\n`
        );
        res.write("data: [DONE]\n\n");
        res.end();
        return;
      }

      res.writeHead(404);
      res.end();
    });

    await new Promise<void>((resolve) => {
      server.listen(0, "127.0.0.1", () => resolve());
    });
    const addr = server.address();
    if (typeof addr === "object" && addr) {
      baseUrl = `http://127.0.0.1:${addr.port}/v1`;
    }
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  it("validates API key and lists models from /v1/models", async () => {
    const client = new FreeLLMClient();
    const models = await client.validateAndListModels(baseUrl, "freellmapi-valid");
    expect(models.map((m) => m.id)).toEqual(["auto", "llama-3.3-70b"]);
  });

  it("throws a clear error on 401 invalid API key", async () => {
    const client = new FreeLLMClient();
    await expect(client.validateAndListModels(baseUrl, "wrong-key")).rejects.toThrow(/Invalid FreeLLM API key/);
  });

  it("streams SSE content deltas and accumulates tool_calls", async () => {
    const client = new FreeLLMClient();
    const deltas: string[] = [];
    const result = await client.streamChatCompletion(
      {
        baseUrl,
        apiKey: "freellmapi-valid",
        model: "auto",
        messages: [{ role: "user", content: "hi" }],
      },
      { onDelta: (d) => deltas.push(d) }
    );

    expect(deltas.join("")).toBe("Hello world!");
    expect(result.content).toBe("Hello world!");
    expect(result.toolCalls).toEqual([
      {
        id: "call_1",
        type: "function",
        function: {
          name: "read_file",
          arguments: '{"path":"README.md"}',
        },
      },
    ]);
  });
});
