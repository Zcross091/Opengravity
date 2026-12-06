import * as vscode from "vscode";
import fs from "node:fs/promises";
import path from "node:path";
import { ContextItem } from "../shared/protocol";
import { resolveSafePath } from "./WorkspaceTools";

export class ContextResolver {
  async searchSuggestions(query: string): Promise<ContextItem[]> {
    const items: ContextItem[] = [];
    const activeEditor = vscode.window.activeTextEditor;
    if (activeEditor && !activeEditor.selection.isEmpty) {
      items.push({
        type: "selection",
        label: "@selection (Active Editor Selection)",
      });
    }

    const pattern = query.trim() ? `**/*${query.trim()}*` : "**/*";
    const uris = await vscode.workspace.findFiles(
      pattern,
      "{**/node_modules/**,**/.git/**,**/dist/**}",
      15
    );

    for (const uri of uris) {
      const rel = vscode.workspace.asRelativePath(uri, false).replace(/\\/g, "/");
      items.push({
        type: "file",
        label: `@file:${rel}`,
        path: rel,
      });
    }

    return items;
  }

  async resolveMentions(prompt: string, workspaceRoot?: string): Promise<string> {
    const contextBlocks: string[] = [];

    if (prompt.includes("@selection")) {
      const editor = vscode.window.activeTextEditor;
      if (editor && !editor.selection.isEmpty) {
        const selected = editor.document.getText(editor.selection);
        const rel = vscode.workspace.asRelativePath(editor.document.uri, false);
        contextBlocks.push(`### Active Selection (${rel})\n\`\`\`\n${selected}\n\`\`\``);
      }
    }

    if (workspaceRoot) {
      const fileMatches = prompt.matchAll(/@file:([^\s]+)/g);
      const failedMentions: string[] = [];
      for (const match of fileMatches) {
        const relPath = match[1];
        try {
          const abs = resolveSafePath(workspaceRoot, relPath);
          const content = await fs.readFile(abs, "utf8");
          const ext = path.extname(relPath).slice(1);
          contextBlocks.push(
            `### File: ${relPath}\n\`\`\`${ext}\n${content.slice(0, 32000)}\n\`\`\``
          );
        } catch {
          failedMentions.push(relPath);
        }
      }
      if (failedMentions.length > 0) {
        contextBlocks.unshift(
          `⚠️ Could not read attached files: ${failedMentions.join(", ")}`
        );
      }
    }

    if (contextBlocks.length === 0) {
      return prompt;
    }

    return `${prompt}\n\n---\nAttached Workspace Context:\n${contextBlocks.join("\n\n")}`;
  }
}
