import fs from "node:fs/promises";
import path from "node:path";
import { spawn } from "node:child_process";
import { OpenAIToolDefinition } from "../api/FreeLLMClient";
import { PendingToolApproval } from "../shared/protocol";

const MAX_READ_BYTES = 120 * 1024;
const MAX_COMMAND_OUTPUT = 24 * 1024;

export const AGENT_TOOL_DEFINITIONS: OpenAIToolDefinition[] = [
  {
    type: "function",
    function: {
      name: "read_file",
      description: "Read the contents of a file inside the current workspace.",
      parameters: {
        type: "object",
        properties: {
          path: { type: "string", description: "Relative path to the file in the workspace." },
          startLine: { type: "number", description: "Optional 1-based start line." },
          endLine: { type: "number", description: "Optional 1-based end line." },
        },
        required: ["path"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "write_file",
      description: "Create or overwrite a file in the workspace. Requires user approval.",
      parameters: {
        type: "object",
        properties: {
          path: { type: "string", description: "Relative path to the file." },
          content: { type: "string", description: "Full file content to write." },
        },
        required: ["path", "content"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "edit_file",
      description: "Replace an exact text block in an existing workspace file. Requires user approval.",
      parameters: {
        type: "object",
        properties: {
          path: { type: "string", description: "Relative path to the file." },
          target: { type: "string", description: "Exact existing text to replace." },
          replacement: { type: "string", description: "New text to insert." },
        },
        required: ["path", "target", "replacement"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "list_dir",
      description: "List files and subdirectories in a workspace directory.",
      parameters: {
        type: "object",
        properties: {
          path: { type: "string", description: "Relative directory path (default '.')." },
        },
      },
    },
  },
  {
    type: "function",
    function: {
      name: "create_dir",
      description: "Create a directory (and parent directories) inside the current workspace.",
      parameters: {
        type: "object",
        properties: {
          path: { type: "string", description: "Relative directory path to create inside the workspace." },
        },
        required: ["path"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "search_files",
      description: "Search for a text pattern across workspace files.",
      parameters: {
        type: "object",
        properties: {
          query: { type: "string", description: "Case-insensitive substring to search for." },
          maxResults: { type: "number", description: "Maximum matching lines (default 30)." },
        },
        required: ["query"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "run_command",
      description:
        "Run a command in the workspace root. Shell operators (&&, ||, |, >, <, ;, &) are NOT supported — arguments are passed directly to the executable. For shell features, write a script file and execute it. Requires user approval.",
      parameters: {
        type: "object",
        properties: {
          command: { type: "string", description: "The command to execute (no shell operators)." },
        },
        required: ["command"],
      },
    },
  },
];

/**
 * Resolves a relative or workspace-local path and guarantees it stays inside workspaceRoot.
 */
export function resolveSafePath(workspaceRoot: string, requestedPath: string): string {
  const rootResolved = path.resolve(workspaceRoot);
  const candidate = path.resolve(rootResolved, requestedPath || ".");
  const relative = path.relative(rootResolved, candidate);

  if (relative.startsWith("..") || path.isAbsolute(relative)) {
    throw new Error(`Access denied: path "${requestedPath}" escapes the workspace root.`);
  }
  return candidate;
}

/**
 * Resolves symlinks on the nearest existing ancestor to prevent symlink escapes outside workspaceRoot.
 */
export async function resolveSafeRealPath(
  workspaceRoot: string,
  requestedPath: string
): Promise<string> {
  const candidate = resolveSafePath(workspaceRoot, requestedPath);
  const realRoot = await fs.realpath(path.resolve(workspaceRoot));

  let probe = candidate;
  const trailingSegments: string[] = [];
  while (true) {
    try {
      const realProbe = await fs.realpath(probe);
      const rel = path.relative(realRoot, realProbe);
      if (rel.startsWith("..") || path.isAbsolute(rel)) {
        throw new Error(`Access denied: path "${requestedPath}" resolves outside the workspace root.`);
      }
      return path.join(realProbe, ...trailingSegments.reverse());
    } catch (err) {
      if ((err as NodeJS.ErrnoException)?.code !== "ENOENT") {
        throw err;
      }
      const parent = path.dirname(probe);
      if (parent === probe) {
        throw err;
      }
      trailingSegments.push(path.basename(probe));
      probe = parent;
    }
  }
}

export function isMutatingTool(toolName: string): boolean {
  return toolName === "write_file" || toolName === "edit_file" || toolName === "run_command";
}

export class WorkspaceTools {
  constructor(private readonly workspaceRoot: string) {}

  async buildApprovalPreview(
    requestId: string,
    toolName: string,
    args: Record<string, unknown>
  ): Promise<PendingToolApproval> {
    if (toolName === "write_file") {
      const relPath = String(args.path ?? "");
      const content = String(args.content ?? "");
      const absPath = resolveSafePath(this.workspaceRoot, relPath);
      const before = await fs.readFile(absPath, "utf8").catch(() => "");
      return {
        requestId,
        toolName,
        summary: `Write file: ${relPath}`,
        diffPreview: { filePath: relPath, before, after: content },
      };
    }

    if (toolName === "edit_file") {
      const relPath = String(args.path ?? "");
      const target = String(args.target ?? "");
      const replacement = String(args.replacement ?? "");
      const absPath = resolveSafePath(this.workspaceRoot, relPath);
      const before = await fs.readFile(absPath, "utf8");
      if (!before.includes(target)) {
        throw new Error(`Target snippet not found in ${relPath}.`);
      }
      const after = before.replace(target, replacement);
      return {
        requestId,
        toolName,
        summary: `Edit file: ${relPath}`,
        diffPreview: { filePath: relPath, before, after },
      };
    }

    if (toolName === "run_command") {
      const command = String(args.command ?? "");
      return {
        requestId,
        toolName,
        summary: "Run terminal command",
        command,
      };
    }

    return {
      requestId,
      toolName,
      summary: `Execute ${toolName}`,
    };
  }

  async execute(toolName: string, args: Record<string, unknown>): Promise<string> {
    switch (toolName) {
      case "read_file":
        return this.readFile(
          String(args.path ?? ""),
          typeof args.startLine === "number" ? args.startLine : undefined,
          typeof args.endLine === "number" ? args.endLine : undefined
        );
      case "write_file":
        return this.writeFile(String(args.path ?? ""), String(args.content ?? ""));
      case "edit_file":
        return this.editFile(
          String(args.path ?? ""),
          String(args.target ?? ""),
          String(args.replacement ?? "")
        );
      case "list_dir":
        return this.listDir(String(args.path ?? "."));
      case "create_dir":
        return this.createDir(String(args.path ?? ""));
      case "search_files":
        return this.searchFiles(
          String(args.query ?? ""),
          typeof args.maxResults === "number" ? args.maxResults : 30
        );
      case "run_command":
        return this.runCommand(String(args.command ?? ""));
      default:
        throw new Error(`Unknown tool: ${toolName}`);
    }
  }

  private async readFile(relPath: string, startLine?: number, endLine?: number): Promise<string> {
    const absPath = await resolveSafeRealPath(this.workspaceRoot, relPath);
    const stat = await fs.stat(absPath);
    if (stat.size > MAX_READ_BYTES && startLine === undefined) {
      const buf = await fs.readFile(absPath, "utf8");
      return buf.slice(0, MAX_READ_BYTES) + "\n...[truncated]";
    }
    const content = await fs.readFile(absPath, "utf8");
    if (startLine === undefined && endLine === undefined) {
      return content;
    }
    const lines = content.split(/\r?\n/);
    const start = Math.max(1, startLine ?? 1) - 1;
    const end = Math.min(lines.length, endLine ?? lines.length);
    return lines.slice(start, end).join("\n");
  }

  private async writeFile(relPath: string, content: string): Promise<string> {
    const absPath = await resolveSafeRealPath(this.workspaceRoot, relPath);
    await fs.mkdir(path.dirname(absPath), { recursive: true });
    await fs.writeFile(absPath, content, "utf8");
    return `Wrote ${content.length} characters to ${relPath}.`;
  }

  private async editFile(relPath: string, target: string, replacement: string): Promise<string> {
    const absPath = await resolveSafeRealPath(this.workspaceRoot, relPath);
    const existing = await fs.readFile(absPath, "utf8");
    if (!existing.includes(target)) {
      throw new Error(`Target snippet not found in ${relPath}.`);
    }
    const updated = existing.replace(target, replacement);
    await fs.writeFile(absPath, updated, "utf8");
    return `Updated ${relPath}.`;
  }

  private async listDir(relPath: string): Promise<string> {
    const absPath = await resolveSafeRealPath(this.workspaceRoot, relPath);
    const entries = await fs.readdir(absPath, { withFileTypes: true });
    return entries
      .filter((e) => e.name !== ".git" && e.name !== "node_modules")
      .map((e) => `${e.isDirectory() ? "[dir]" : "[file]"} ${e.name}`)
      .join("\n");
  }

  private async createDir(relPath: string): Promise<string> {
    if (!relPath.trim()) {
      throw new Error("Directory path cannot be empty.");
    }
    const absPath = await resolveSafeRealPath(this.workspaceRoot, relPath);
    await fs.mkdir(absPath, { recursive: true });
    return `Created directory ${relPath}.`;
  }

  private async searchFiles(query: string, maxResults: number): Promise<string> {
    if (!query.trim()) {
      return "Empty search query.";
    }
    const matches: string[] = [];
    const needle = query.toLowerCase();

    const walk = async (dir: string) => {
      if (matches.length >= maxResults) {
        return;
      }
      const entries = await fs.readdir(dir, { withFileTypes: true });
      for (const entry of entries) {
        if (matches.length >= maxResults) {
          return;
        }
        if (entry.name === ".git" || entry.name === "node_modules" || entry.name === "dist") {
          continue;
        }
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          await walk(full);
        } else {
          const stat = await fs.stat(full).catch(() => null);
          if (!stat || stat.size > MAX_READ_BYTES) {
            continue;
          }
          const text = await fs.readFile(full, "utf8").catch(() => "");
          const lines = text.split(/\r?\n/);
          for (let i = 0; i < lines.length; i++) {
            if (lines[i].toLowerCase().includes(needle)) {
              const rel = path.relative(this.workspaceRoot, full).replace(/\\/g, "/");
              matches.push(`${rel}:${i + 1}: ${lines[i].trim()}`);
              if (matches.length >= maxResults) {
                return;
              }
            }
          }
        }
      }
    };

    await walk(this.workspaceRoot);
    return matches.length > 0 ? matches.join("\n") : "No matches found.";
  }

  private async runCommand(command: string): Promise<string> {
    if (!command.trim()) {
      throw new Error("Command cannot be empty.");
    }
    const argv = this.parseCommand(command);
    const [cmd, ...args] = argv;

    return new Promise<string>((resolve, reject) => {
      const child = spawn(cmd, args, {
        cwd: this.workspaceRoot,
        timeout: 30000,
        windowsHide: true,
        stdio: ["ignore", "pipe", "pipe"],
      });
      let stdout = "";
      let stderr = "";
      child.stdout?.on("data", (d: Buffer) => (stdout += d.toString()));
      child.stderr?.on("data", (d: Buffer) => (stderr += d.toString()));
      child.on("error", reject);
      child.on("close", (code: number | null) => {
        const combined = [stdout, stderr].filter(Boolean).join("\n").trim();
        if ((code ?? 0) !== 0) {
          resolve(`Exit code ${code ?? "signal"}: ${combined || "(no output)"}`);
        } else {
          resolve(combined.slice(0, MAX_COMMAND_OUTPUT) || "(command exited 0 with no output)");
        }
      });
    });
  }

  /**
   * Parse a command string into argv, respecting single and double quotes.
   * Does NOT support shell operators (&&, ||, |, >, <, ;, &, subshells).
   * Users needing shell features should write a script file and execute it.
   */
  private parseCommand(command: string): string[] {
    const result: string[] = [];
    let current = "";
    let inSingle = false;
    let inDouble = false;
    for (let i = 0; i < command.length; i++) {
      const ch = command[i];
      if (ch === "'" && !inDouble) {
        inSingle = !inSingle;
      } else if (ch === '"' && !inSingle) {
        inDouble = !inDouble;
      } else if (ch === " " && !inSingle && !inDouble) {
        if (current) {
          result.push(current);
          current = "";
        }
      } else {
        current += ch;
      }
    }
    if (current) result.push(current);
    return result.length > 0 ? result : [command]; // fallback
  }
}
