import crypto from "node:crypto";
import fs from "node:fs/promises";
import http from "node:http";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  compareVersions,
  downloadAndVerifyZip,
  fetchReleaseManifest,
  isTrustedDownloadUrl,
} from "../updates/UpdateService";

describe("UpdateService", () => {
  let server: http.Server;
  let baseUrl: string;
  const sampleZipBytes = Buffer.from("PK\x03\x04opengravity-test-zip-payload");
  const validSha256 = crypto.createHash("sha256").update(sampleZipBytes).digest("hex");

  beforeAll(async () => {
    server = http.createServer((req, res) => {
      if (req.url === "/latest.json") {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify({
            version: "0.2.0",
            tag: "v0.2.0-build.12",
            assetName: "Opengravity-IDE-win32-x64-v0.2.0-build.12.zip",
            downloadUrl: `${baseUrl}/app.zip`,
            sha256: validSha256,
          })
        );
        return;
      }

      if (req.url === "/app.zip") {
        res.writeHead(200, {
          "Content-Type": "application/zip",
          "Content-Length": String(sampleZipBytes.byteLength),
        });
        res.end(sampleZipBytes);
        return;
      }

      res.writeHead(404);
      res.end();
    });

    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));
    const addr = server.address();
    if (typeof addr === "object" && addr) {
      baseUrl = `http://127.0.0.1:${addr.port}`;
    }
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  it("compares semver and -build.N tags accurately", () => {
    expect(compareVersions("v0.1.0-build.7", "v0.1.0-build.8")).toBeGreaterThan(0);
    expect(compareVersions("v0.1.0-build.8", "v0.2.0-build.1")).toBeGreaterThan(0);
    expect(compareVersions("v0.2.0-build.1", "v0.2.0-build.1")).toBe(0);
    expect(compareVersions("v0.2.0-build.5", "v0.1.0-build.99")).toBeLessThan(0);
  });

  it("enforces trusted GitHub release download URLs", () => {
    expect(
      isTrustedDownloadUrl(
        "https://github.com/Zcross091/Opengravity/releases/download/v0.1.0/app.zip"
      )
    ).toBe(true);
    expect(isTrustedDownloadUrl("https://evil.example.com/malware.zip")).toBe(false);
    expect(isTrustedDownloadUrl("http://github.com/Zcross091/Opengravity/app.zip")).toBe(false);
  });

  it("fetches manifest and verifies valid SHA-256 zip download", async () => {
    const manifest = await fetchReleaseManifest(`${baseUrl}/latest.json`, true);
    expect(manifest.tag).toBe("v0.2.0-build.12");

    const zipPath = await downloadAndVerifyZip(manifest, undefined, true);
    const saved = await fs.readFile(zipPath);
    expect(saved.equals(sampleZipBytes)).toBe(true);
    await fs.rm(zipPath, { force: true });
  });

  it("rejects and deletes downloaded zip on SHA-256 mismatch", async () => {
    const manifest = await fetchReleaseManifest(`${baseUrl}/latest.json`, true);
    const tampered = { ...manifest, sha256: "0".repeat(64) };
    await expect(downloadAndVerifyZip(tampered, undefined, true)).rejects.toThrow(
      /SHA-256 verification failed/
    );
  });
});
