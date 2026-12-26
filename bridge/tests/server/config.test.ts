import { writeFile } from "node:fs/promises";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ConfigError, loadConfig } from "../../src/server/config.js";
import { tempDir } from "./helpers.js";

let dir: string;
let cleanup: () => Promise<void>;
beforeEach(async () => ({ dir, cleanup } = await tempDir()));
afterEach(async () => cleanup());

const writeConfig = (value: unknown) =>
  writeFile(path.join(dir, "config.local.json"), typeof value === "string" ? value : JSON.stringify(value));

describe("loadConfig (6.2)", () => {
  it("設定ファイルがなければ初期値", () => {
    const c = loadConfig(dir);
    expect(c).toEqual({
      port: 8787,
      ollamaBaseUrl: "http://127.0.0.1:11434",
      model: "qwen3.5:9b",
      tailscaleHosts: [],
      webOrigins: [],
      dataDir: path.join(dir, "data"),
      distDir: path.resolve(dir, "../dist"),
    });
  });

  it("設定ファイルの値を使う", async () => {
    await writeConfig({ port: 9000, ollamaBaseUrl: "http://localhost:11500", tailscaleHosts: ["My-PC.example.ts.net"] });
    const c = loadConfig(dir);
    expect(c.port).toBe(9000);
    expect(c.ollamaBaseUrl).toBe("http://localhost:11500");
    expect(c.tailscaleHosts).toEqual(["my-pc.example.ts.net"]);
  });

  it("webOrigins は https のサイトの起点(origin)にそろえる", async () => {
    await writeConfig({ webOrigins: ["https://Me.GitHub.io"] });
    expect(loadConfig(dir).webOrigins).toEqual(["https://me.github.io"]);
  });

  it.each(["http://me.github.io", "https://me.github.io/SystematizingEffort/", "*", "https://user@me.github.io", "me.github.io"])(
    "webOrigins に %s は書けない(起動しない)",
    async (origin) => {
      await writeConfig({ webOrigins: [origin] });
      expect(() => loadConfig(dir)).toThrow(ConfigError);
    },
  );

  it.each([
    "http://192.168.1.10:11434",
    "http://example.com:11434",
    "http://localhost.evil.example:11434",
    "http://127.0.0.1.nip.io:11434",
    "http://user:pass@127.0.0.1:11434",
    "http://0.0.0.0:11434",
    "http://[::1]:11434",
    "file:///C:/x",
    "ollama",
  ])("外部の Ollama 接続先 %s を指定すると起動しない", async (url) => {
    await writeConfig({ ollamaBaseUrl: url });
    expect(() => loadConfig(dir)).toThrow(ConfigError);
  });

  it("接続先にパスが付いていると起動しない", async () => {
    await writeConfig({ ollamaBaseUrl: "http://127.0.0.1:11434/api" });
    expect(() => loadConfig(dir)).toThrow(ConfigError);
  });

  it("JSON でない、知らない項目がある、型が違う設定では起動しない", async () => {
    await writeConfig("{ not json");
    expect(() => loadConfig(dir)).toThrow(ConfigError);
    await writeConfig({ ollamaHost: "x" });
    expect(() => loadConfig(dir)).toThrow(ConfigError);
    await writeConfig({ port: "8787" });
    expect(() => loadConfig(dir)).toThrow(ConfigError);
  });
});
