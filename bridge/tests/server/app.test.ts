import { mkdir, writeFile } from "node:fs/promises";
import net, { type AddressInfo } from "node:net";
import path from "node:path";
import type { FastifyInstance } from "fastify";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { MAX_IMAGE_BYTES } from "../../src/judge/image.js";
import { JudgeError, type JudgeInput, type JudgeOutput } from "../../src/judge/types.js";
import { buildApp } from "../../src/server/app.js";
import { type Health, SERVICE_NAME } from "../../src/server/health.js";
import { JobQueue } from "../../src/server/queue.js";
import { JobStore } from "../../src/server/store.js";
import { deferred, JPEG, output, recordingJudge, tempDir, uuid, waitFor } from "./helpers.js";

let dir: string;
let cleanup: () => Promise<void>;
let store: JobStore;
let app: FastifyInstance | undefined;
let baseUrl: string;

beforeEach(async () => {
  ({ dir, cleanup } = await tempDir());
  store = new JobStore(path.join(dir, "data"));
  await store.init();
});
afterEach(async () => {
  await app?.close();
  app = undefined;
  await cleanup();
});

const health: Health = { service: SERVICE_NAME, ollama: "ok", model: "qwen3.5:9b", modelAvailable: true };

async function start(
  judgeImpl?: (input: JudgeInput, call: number) => Promise<JudgeOutput>,
  extra: { tailscaleHosts?: string[]; webOrigins?: string[]; distDir?: string } = {},
) {
  const r = recordingJudge(judgeImpl);
  const queue = new JobQueue({ store, judge: r.judge });
  app = await buildApp({
    store,
    queue,
    health: async () => health,
    tailscaleHosts: extra.tailscaleHosts ?? [],
    webOrigins: extra.webOrigins ?? [],
    ...(extra.distDir ? { distDir: extra.distDir } : {}),
  });
  await app.listen({ host: "127.0.0.1", port: 0 });
  baseUrl = `http://127.0.0.1:${(app.server.address() as AddressInfo).port}`;
  return { r, queue };
}

const config = (evidence: "photo" | "text" = "text", patch: Record<string, unknown> = {}) => ({
  enabled: true,
  evidence,
  criterion: "床に物が落ちていない",
  selfImage: "部屋をすぐ使える状態に保てる人",
  temperature: 0.7,
  votes: 3,
  ...patch,
});

function form(meta: unknown, image?: Uint8Array, filename = "../../evil.jpg"): FormData {
  const fd = new FormData();
  fd.append("meta", typeof meta === "string" ? meta : JSON.stringify(meta));
  if (image) fd.append("image", new Blob([image], { type: "image/jpeg" }), filename);
  return fd;
}

const post = (fd: FormData, headers: Record<string, string> = {}) =>
  fetch(`${baseUrl}/api/judgements`, { method: "POST", body: fd, headers });
const getJob = (id: string) => fetch(`${baseUrl}/api/judgements/${id}`);

describe("POST /api/judgements と GET /api/judgements/:id (6.2)", () => {
  it("一行説明を受け付けて 202、判定の後は結果を返し、入力は返さない", async () => {
    const { r, queue } = await start();
    const res = await post(form({ id: uuid(1), config: config("text"), text: "  床の物を棚に戻した " }));
    expect(res.status).toBe(202);
    expect(await res.json()).toEqual({ id: uuid(1), status: "queued" });
    expect(res.headers.get("cache-control")).toBe("no-store");
    await queue.whenIdle();
    expect(r.calls[0]).toMatchObject({ evidence: { kind: "text", text: "床の物を棚に戻した" }, votes: 3 });

    const got = await getJob(uuid(1));
    expect(got.status).toBe(200);
    expect(got.headers.get("cache-control")).toBe("no-store");
    const body = await got.json();
    expect(body).toMatchObject({ id: uuid(1), status: "done", result: { verdict: "clear", reflection: "一言" } });
    expect(JSON.stringify(body)).not.toContain("部屋をすぐ使える状態に保てる人");
    expect(JSON.stringify(body)).not.toContain("床の物を棚に戻した");
  });

  it("同じ id の再送は新しく実行せず、今の状態を返す", async () => {
    const gate = deferred<JudgeOutput>();
    const { r, queue } = await start(() => gate.promise);
    const meta = { id: uuid(1), config: config("text"), text: "片付けた" };
    expect((await post(form(meta))).status).toBe(202);
    await waitFor(() => r.calls.length === 1);
    const again = await post(form(meta));
    expect(again.status).toBe(200);
    expect(await again.json()).toEqual({ id: uuid(1), status: "running" });
    gate.resolve(output());
    await queue.whenIdle();
    const third = await post(form(meta));
    expect(await third.json()).toEqual({ id: uuid(1), status: "done" });
    expect(r.calls).toHaveLength(1);
  });

  it("同じ id が同時に送られても1回だけ登録する", async () => {
    const { r, queue } = await start();
    const meta = { id: uuid(1), config: config("text"), text: "片付けた" };
    const statuses = (await Promise.all([post(form(meta)), post(form(meta)), post(form(meta))])).map((x) => x.status);
    await queue.whenIdle();
    expect(statuses.filter((s) => s === 202)).toHaveLength(1);
    expect(r.calls).toHaveLength(1);
  });

  it.each(["not-a-uuid", "../../etc/passwd", "00000000-0000-4000-8000-00000000000g", ""])(
    "UUID でない id「%s」は 400",
    async (id) => {
      await start();
      const res = await post(form({ id, config: config("text"), text: "片付けた" }));
      expect(res.status).toBe(400);
      expect(await res.json()).toEqual({ error: "invalid_id" });
    },
  );

  it("GET で UUID でない id は 400、ない id は 404", async () => {
    await start();
    expect((await getJob("not-a-uuid")).status).toBe(400);
    const missing = await getJob(uuid(9));
    expect(missing.status).toBe(404);
    expect(await missing.json()).toEqual({ error: "not_found" });
  });

  it.each<[string, () => FormData]>([
    ["meta が JSON でない", () => form("{ broken")],
    ["votes が 2", () => form({ id: uuid(1), config: config("text", { votes: 2 }), text: "x" })],
    ["温度0で3票", () => form({ id: uuid(1), config: config("text", { temperature: 0 }), text: "x" })],
    ["一行説明がない", () => form({ id: uuid(1), config: config("text") })],
    ["クリア条件が201文字", () => form({ id: uuid(1), config: config("text", { criterion: "あ".repeat(201) }), text: "x" })],
    ["写真の設定なのに写真がない", () => form({ id: uuid(1), config: config("photo") })],
    ["一行説明の設定なのに写真がある", () => form({ id: uuid(1), config: config("text"), text: "x" }, JPEG())],
  ])("%s → 400 invalid_input で、何も登録しない", async (_name, make) => {
    const { r } = await start();
    const res = await post(make());
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "invalid_input" });
    expect(await store.list()).toEqual([]);
    expect(await store.listImageFiles()).toEqual([]);
    expect(r.calls).toHaveLength(0);
  });

  it("multipart でない送信は 400", async () => {
    await start();
    const res = await fetch(`${baseUrl}/api/judgements`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: uuid(1) }),
    });
    expect(res.status).toBe(400);
  });
});

describe("DELETE /api/judgements/:id(受け取った結果を消す)", () => {
  const del = (id: string, headers: Record<string, string> = {}) =>
    fetch(`${baseUrl}/api/judgements/${id}`, { method: "DELETE", headers });

  it("終わった仕事は消して 204。その後の GET は 404", async () => {
    const { queue } = await start();
    await post(form({ id: uuid(1), config: config("text"), text: "片付けた" }));
    await queue.whenIdle();
    const res = await del(uuid(1));
    expect(res.status).toBe(204);
    expect(await store.get(uuid(1))).toBeUndefined();
    expect((await getJob(uuid(1))).status).toBe(404);
  });

  it("失敗で終わった仕事も消せる", async () => {
    const { queue } = await start(async () => {
      throw new JudgeError("timeout", "x");
    });
    await post(form({ id: uuid(1), config: config("text"), text: "片付けた" }));
    await queue.whenIdle();
    expect((await del(uuid(1))).status).toBe(204);
    expect(await store.get(uuid(1))).toBeUndefined();
  });

  it("まだ終わっていない仕事は 409 で、消さない", async () => {
    const gate = deferred<JudgeOutput>();
    const { queue } = await start(() => gate.promise);
    await post(form({ id: uuid(1), config: config("text"), text: "片付けた" }));
    const res = await del(uuid(1));
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: "not_finished" });
    expect(await store.get(uuid(1))).toBeDefined();
    gate.resolve(output());
    await queue.whenIdle();
  });

  it("ない id は 204(何度消しても同じ)。UUID でない id は 400", async () => {
    await start();
    expect((await del(uuid(9))).status).toBe(204);
    expect((await del("not-a-uuid")).status).toBe(400);
  });

  it("許可していない Origin からは 403 で、消さない", async () => {
    const { queue } = await start();
    await post(form({ id: uuid(1), config: config("text"), text: "片付けた" }));
    await queue.whenIdle();
    expect((await del(uuid(1), { origin: "https://evil.example" })).status).toBe(403);
    expect(await store.get(uuid(1))).toBeDefined();
  });
});

describe("写真 (6.2, 6.3)", () => {
  it("送られたファイル名は使わず {id}.jpg に保存し、成功したら削除する", async () => {
    const gate = deferred<JudgeOutput>();
    const { r, queue } = await start(() => gate.promise);
    const res = await post(form({ id: uuid(1), config: config("photo") }, JPEG(100), "../../evil.jpg"));
    expect(res.status).toBe(202);
    await waitFor(() => r.calls.length === 1);
    expect(await store.listImageFiles()).toEqual([`${uuid(1)}.jpg`]);
    const call = r.calls[0];
    expect(call?.evidence.kind === "photo" && call.evidence.image.length).toBe(100);
    gate.resolve(output());
    await queue.whenIdle();
    expect(await store.listImageFiles()).toEqual([]);
    expect(await (await getJob(uuid(1))).json()).toMatchObject({ status: "done" });
  });

  it("判定が失敗しても写真を削除し、エラーの code を返す", async () => {
    const { queue } = await start(async () => {
      throw new JudgeError("ollama_unreachable", "x");
    });
    expect((await post(form({ id: uuid(1), config: config("photo") }, JPEG()))).status).toBe(202);
    await queue.whenIdle();
    expect(await store.listImageFiles()).toEqual([]);
    expect(await (await getJob(uuid(1))).json()).toMatchObject({ status: "error", errorCode: "ollama_unreachable" });
  });

  it("中身がテキストの写真は 400 image_unreadable で、保存しない", async () => {
    await start();
    const res = await post(form({ id: uuid(1), config: config("photo") }, new TextEncoder().encode("hello")));
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "image_unreadable" });
    expect(await store.listImageFiles()).toEqual([]);
    expect(await store.list()).toEqual([]);
  });

  it("10MB ちょうどは受け付け、10MB+1バイトは 413 image_unreadable", async () => {
    const { queue } = await start();
    expect((await post(form({ id: uuid(1), config: config("photo") }, JPEG(MAX_IMAGE_BYTES)))).status).toBe(202);
    const big = await post(form({ id: uuid(2), config: config("photo") }, JPEG(MAX_IMAGE_BYTES + 1)));
    expect(big.status).toBe(413);
    expect(await big.json()).toEqual({ error: "image_unreadable" });
    await queue.whenIdle();
    expect(await store.listImageFiles()).toEqual([]);
    expect((await store.list()).map((j) => j.id)).toEqual([uuid(1)]);
  });

  it("同時に3件送っても1件ずつ処理し、終わった後に写真が残らない", async () => {
    const { r, queue } = await start(async () => {
      await new Promise((res) => setTimeout(res, 30));
      return output();
    });
    const results = await Promise.all(
      [1, 2, 3].map((n) => post(form({ id: uuid(n), config: config("photo") }, JPEG(50 + n)))),
    );
    expect(results.map((x) => x.status)).toEqual([202, 202, 202]);
    await queue.whenIdle();
    expect(r.calls).toHaveLength(3);
    expect(r.maxActive).toBe(1);
    expect(await store.listImageFiles()).toEqual([]);
  });
});

describe("Host と Origin の確認 (6.2)", () => {
  const inject = (headers: Record<string, string>) => app!.inject({ method: "GET", url: "/api/health", headers });

  it("127.0.0.1 と localhost は許可する", async () => {
    await start();
    expect((await inject({ host: "127.0.0.1:8787" })).statusCode).toBe(200);
    expect((await inject({ host: "localhost:8787", origin: "http://localhost:8787" })).statusCode).toBe(200);
  });

  it.each(["evil.example", "evil.example:8787", "127.0.0.1.evil.example", "localhost.evil.example"])(
    "許可していない Host「%s」は 403",
    async (host) => {
      await start();
      const res = await inject({ host });
      expect(res.statusCode).toBe(403);
    },
  );

  it("Host ヘッダーがない(HTTP/1.0)なら 403", async () => {
    await start();
    const { port } = app!.server.address() as AddressInfo;
    const raw = await new Promise<string>((resolve, reject) => {
      const socket = net.connect(port, "127.0.0.1", () => socket.write("GET /api/health HTTP/1.0\r\n\r\n"));
      let data = "";
      socket.on("data", (c) => (data += c));
      socket.on("end", () => resolve(data));
      socket.on("error", reject);
    });
    expect(raw.split("\r\n")[0]).toContain("403");
  });

  it.each(["http://evil.example", "https://localhost.evil.example", "null", "not a url"])(
    "許可していない Origin「%s」は 403",
    async (origin) => {
      await start();
      const res = await inject({ host: "127.0.0.1:8787", origin });
      expect(res.statusCode).toBe(403);
      expect(res.json()).toEqual({ error: "forbidden_origin" });
    },
  );

  it("許可していない Origin からの POST は 403 で、登録しない", async () => {
    await start();
    const res = await post(form({ id: uuid(1), config: config("text"), text: "x" }), { Origin: "http://evil.example" });
    expect(res.status).toBe(403);
    expect(await store.list()).toEqual([]);
  });

  it("設定した Tailscale のホスト名は許可する", async () => {
    await start(undefined, { tailscaleHosts: ["my-pc.example.ts.net"] });
    expect(
      (await inject({ host: "my-pc.example.ts.net", origin: "https://my-pc.example.ts.net" })).statusCode,
    ).toBe(200);
    expect((await inject({ host: "other-pc.example.ts.net" })).statusCode).toBe(403);
  });
});

describe("GitHub Pages など、設定したサイトからの呼び出し (webOrigins)", () => {
  const WEB = "https://me.github.io";
  const TS = "my-pc.example.ts.net";
  const startWeb = () => start(undefined, { tailscaleHosts: [TS], webOrigins: [WEB] });

  it("設定したサイトからの GET は通し、そのサイトにだけ読むことを許す", async () => {
    await startWeb();
    const res = await app!.inject({ method: "GET", url: "/api/health", headers: { host: TS, origin: WEB } });
    expect(res.statusCode).toBe(200);
    expect(res.headers["access-control-allow-origin"]).toBe(WEB);
    expect(String(res.headers["vary"])).toContain("Origin");
  });

  it("設定したサイトからの提出(POST)を受け付ける", async () => {
    const { queue } = await startWeb();
    const res = await post(form({ id: uuid(1), config: config("text"), text: "x" }), { Origin: WEB });
    expect(res.status).toBe(202);
    expect(res.headers.get("access-control-allow-origin")).toBe(WEB);
    await queue.whenIdle();
  });

  it("事前確認(OPTIONS)に 204 で答え、使ってよい方法とヘッダーを返す", async () => {
    await startWeb();
    const res = await app!.inject({
      method: "OPTIONS",
      url: "/api/judgements",
      headers: {
        host: TS,
        origin: WEB,
        "access-control-request-method": "POST",
        "access-control-request-private-network": "true",
      },
    });
    expect(res.statusCode).toBe(204);
    expect(res.headers["access-control-allow-origin"]).toBe(WEB);
    expect(String(res.headers["access-control-allow-methods"])).toContain("POST");
    expect(String(res.headers["access-control-allow-methods"])).toContain("DELETE");
    expect(res.headers["access-control-allow-private-network"]).toBe("true");
  });

  it.each(["https://other.github.io", "https://me.github.io.evil.example", "http://me.github.io"])(
    "設定していないサイト %s からは 403 で、読むことを許さない",
    async (origin) => {
      await startWeb();
      for (const method of ["GET", "OPTIONS"] as const) {
        const res = await app!.inject({ method, url: "/api/health", headers: { host: TS, origin } });
        expect(res.statusCode).toBe(403);
        expect(res.headers["access-control-allow-origin"]).toBeUndefined();
      }
    },
  );

  it("設定したサイトでも、/api 以外(画面)は 403", async () => {
    await startWeb();
    const res = await app!.inject({ method: "GET", url: "/SystematizingEffort/", headers: { host: TS, origin: WEB } });
    expect(res.statusCode).toBe(403);
  });

  it("同じ接続元からの呼び出しには、読むことを許すヘッダーを付けない(今まで通り)", async () => {
    await startWeb();
    const res = await app!.inject({ method: "GET", url: "/api/health", headers: { host: TS, origin: `https://${TS}` } });
    expect(res.statusCode).toBe(200);
    expect(res.headers["access-control-allow-origin"]).toBeUndefined();
  });
});

describe("GET /api/health", () => {
  it("bridge の印と Ollama の状態を返す", async () => {
    await start();
    const res = await fetch(`${baseUrl}/api/health`);
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.json()).toEqual(health);
  });
});

describe("画面の配信 (6.1)", () => {
  async function startWithDist() {
    const distDir = path.join(dir, "dist");
    await mkdir(path.join(distDir, "assets"), { recursive: true });
    await writeFile(path.join(distDir, "index.html"), "<!doctype html><title>app</title>");
    await writeFile(path.join(distDir, "assets", "app.js"), "console.log(1)");
    await start(undefined, { distDir });
  }

  it("/ は /SystematizingEffort/ へ転送する", async () => {
    await startWithDist();
    const res = await fetch(`${baseUrl}/`, { redirect: "manual" });
    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toBe("/SystematizingEffort/");
  });

  it("/SystematizingEffort/ で index.html、ファイルはそのまま返す", async () => {
    await startWithDist();
    expect(await (await fetch(`${baseUrl}/SystematizingEffort/`)).text()).toContain("<title>app</title>");
    const js = await fetch(`${baseUrl}/SystematizingEffort/assets/app.js`);
    expect(js.status).toBe(200);
    expect(await js.text()).toBe("console.log(1)");
  });

  it("このパスの下で存在しないファイルは index.html を返す", async () => {
    await startWithDist();
    for (const p of ["habits", "habits/abc/edit"]) {
      const res = await fetch(`${baseUrl}/SystematizingEffort/${p}`);
      expect(res.status).toBe(200);
      expect(await res.text()).toContain("<title>app</title>");
    }
  });

  it("パスの外や、上の階層への移動は返さない", async () => {
    await startWithDist();
    expect((await fetch(`${baseUrl}/other`)).status).toBe(404);
    const traversal = await fetch(`${baseUrl}/SystematizingEffort/..%2f..%2fdata%2fjobs`);
    expect(await traversal.text()).not.toContain('"status"');
  });

  it("dist がなくても API は動く", async () => {
    await start(undefined, { distDir: path.join(dir, "no-dist") });
    expect((await fetch(`${baseUrl}/api/health`)).status).toBe(200);
    expect((await fetch(`${baseUrl}/SystematizingEffort/`)).status).toBe(404);
  });
});
