import http from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, it } from "vitest";
import { createOllamaClient } from "../../src/judge/ollama.js";
import { buildJudgeRequest } from "../../src/judge/prompt.js";
import { JudgeError } from "../../src/judge/types.js";

const request = buildJudgeRequest(
  {
    evidence: { kind: "text", text: "片付けた" },
    criterion: "床に物が落ちていない",
    selfImage: "自分像",
    temperature: 0.7,
    votes: 1,
  },
  undefined,
  "qwen3.5:9b",
  1,
);

let servers: http.Server[] = [];
afterEach(async () => {
  await Promise.all(
    servers.map(
      (s) =>
        new Promise<void>((r) => {
          s.closeAllConnections();
          s.close(() => r());
        }),
    ),
  );
  servers = [];
});

async function startServer(handler: http.RequestListener): Promise<string> {
  const server = http.createServer(handler);
  servers.push(server);
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", () => r()));
  const { port } = server.address() as AddressInfo;
  return `http://127.0.0.1:${port}`;
}

async function codeOf(p: Promise<unknown>): Promise<string | undefined> {
  try {
    await p;
  } catch (e) {
    return e instanceof JudgeError ? e.code : `not-judge-error: ${String(e)}`;
  }
  return undefined;
}

describe("OllamaClient (5.1, 7.3)", () => {
  it("200 の JSON を読み、/api/chat に JSON で POST する", async () => {
    let seen: { method?: string; url?: string; type?: string; body?: unknown } = {};
    const baseUrl = await startServer((req, res) => {
      let data = "";
      req.on("data", (c) => (data += c));
      req.on("end", () => {
        seen = { method: req.method, url: req.url, type: req.headers["content-type"], body: JSON.parse(data) };
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end('{"message":{"content":"x"},"done":true}');
      });
    });
    const body = await createOllamaClient({ baseUrl }).chat(request);
    expect(body).toEqual({ message: { content: "x" }, done: true });
    expect(seen.method).toBe("POST");
    expect(seen.url).toBe("/api/chat");
    expect(seen.type).toContain("application/json");
    expect(seen.body).toEqual(JSON.parse(JSON.stringify(request)));
  });

  it("末尾に / が付いた接続先でも /api/chat に送る", async () => {
    let url = "";
    const baseUrl = await startServer((req, res) => {
      url = req.url ?? "";
      res.writeHead(200);
      res.end("{}");
    });
    await createOllamaClient({ baseUrl: baseUrl + "/" }).chat(request);
    expect(url).toBe("/api/chat");
  });

  it("200 以外 → ollama_http_error", async () => {
    const baseUrl = await startServer((_req, res) => {
      res.writeHead(500, { "Content-Type": "application/json" });
      res.end('{"error":"model not found"}');
    });
    expect(await codeOf(createOllamaClient({ baseUrl }).chat(request))).toBe("ollama_http_error");
  });

  it("JSON でない応答 → ollama_http_error", async () => {
    const baseUrl = await startServer((_req, res) => {
      res.writeHead(200, { "Content-Type": "text/html" });
      res.end("<html>hello</html>");
    });
    expect(await codeOf(createOllamaClient({ baseUrl }).chat(request))).toBe("ollama_http_error");
  });

  it("時間切れ → timeout", async () => {
    const baseUrl = await startServer(() => {
      // 応答しない
    });
    expect(await codeOf(createOllamaClient({ baseUrl, timeoutMs: 200 }).chat(request))).toBe("timeout");
  });

  it("本文の途中で止まっても時間切れ → timeout", async () => {
    const baseUrl = await startServer((_req, res) => {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.write('{"message":');
    });
    expect(await codeOf(createOllamaClient({ baseUrl, timeoutMs: 300 }).chat(request))).toBe("timeout");
  });

  it("接続拒否 → ollama_unreachable", async () => {
    const baseUrl = await startServer(() => {});
    const server = servers.pop();
    await new Promise<void>((r) => server?.close(() => r()));
    expect(await codeOf(createOllamaClient({ baseUrl }).chat(request))).toBe("ollama_unreachable");
  });

  it("リダイレクトに従わない → ollama_http_error", async () => {
    let followed = false;
    const target = await startServer((_req, res) => {
      followed = true;
      res.writeHead(200);
      res.end("{}");
    });
    const baseUrl = await startServer((_req, res) => {
      res.writeHead(307, { Location: target + "/api/chat" });
      res.end();
    });
    expect(await codeOf(createOllamaClient({ baseUrl }).chat(request))).toBe("ollama_http_error");
    expect(followed).toBe(false);
  });

  it("既定の制限時間は120秒", async () => {
    const { DEFAULT_TIMEOUT_MS } = await import("../../src/judge/ollama.js");
    expect(DEFAULT_TIMEOUT_MS).toBe(120_000);
  });
});
