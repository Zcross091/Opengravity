import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { WorkspaceTools, resolveSafePath } from "../agent/WorkspaceTools";

describe("WorkspaceTools & resolveSafePath", () => {
  let tmpRoot: string;

  beforeAll(async () => {
    tmpRoot = await fs.mkdtemp(path.join(os.tmpdir(), "opengravity-tools-"));
    await fs.writeFile(path.join(tmpRoot, "hello.txt"), "line1\nline2\nline3\n", "utf8");
  });

  afterAll(async () => {
    await fs.rm(tmpRoot, { recursive: true, force: true });
  });

  it("blocks path traversal and absolute paths outside workspace root", async () => {
    expect(() => resolveSafePath(tmpRoot, "../outside.txt")).toThrow(/Access denied/);
    expect(() => resolveSafePath(tmpRoot, "../../Windows/System32")).toThrow(/Access denied/);
    expect(() => resolveSafePath(tmpRoot, path.resolve(tmpRoot, "..", "outside.txt"))).toThrow(
      /Access denied/
    );
  });

  it("reads, edits, writes, creates dirs, lists, and searches files inside workspace", async () => {
    const tools = new WorkspaceTools(tmpRoot);

    const dirRes = await tools.execute("create_dir", { path: "nested/folder" });
    expect(dirRes).toContain("Created directory nested/folder");

    const readRes = await tools.execute("read_file", { path: "hello.txt", startLine: 2, endLine: 2 });
    expect(readRes).toBe("line2");

    await tools.execute("edit_file", {
      path: "hello.txt",
      target: "line2",
      replacement: "updated_line2",
    });
    const afterEdit = await tools.execute("read_file", { path: "hello.txt" });
    expect(afterEdit).toContain("updated_line2");

    await tools.execute("write_file", { path: "sub/new.txt", content: "alpha\nbeta" });
    const listRes = await tools.execute("list_dir", { path: "." });
    expect(listRes).toContain("[file] hello.txt");
    expect(listRes).toContain("[dir] sub");

    const searchRes = await tools.execute("search_files", { query: "updated_line2" });
    expect(searchRes).toContain("hello.txt:2:");
  });
});
