// HTTP の受付(JUDGE_SPEC 6.1, 6.2)。受付と保存と順番待ちへの登録だけを行い、判定の中身には触れない
import { existsSync } from "node:fs";
import path from "node:path";
import multipart from "@fastify/multipart";
import fastifyStatic from "@fastify/static";
import Fastify, { type FastifyInstance, type FastifyReply, type FastifyServerOptions } from "fastify";
import { z } from "zod";
import { checkImage, MAX_IMAGE_BYTES } from "../judge/image.js";
import { JudgeError, parseJudgeInput } from "../judge/types.js";
import type { HealthCheck } from "./health.js";
import type { JobQueue } from "./queue.js";
import { type Job, type JobStore, UUID_PATTERN } from "./store.js";

export const BASE_PATH = "/SystematizingEffort/";

export interface AppOptions {
  store: JobStore;
  queue: JobQueue;
  health: HealthCheck;
  /** Host と Origin で許可する Tailscale のホスト名 */
  tailscaleHosts: string[];
  /** /api の呼び出しを許す別のサイトの起点(例: https://me.github.io)。そのサイトに CORS で読むことを許す */
  webOrigins?: string[];
  /** 既存アプリのビルド結果。なければ画面は配信しない */
  distDir?: string;
  logger?: FastifyServerOptions["logger"];
  now?: () => Date;
}

const metaSchema = z.object({
  id: z.string().regex(UUID_PATTERN),
  config: z.object({
    enabled: z.boolean().optional(),
    evidence: z.enum(["photo", "text"]),
    criterion: z.string(),
    selfImage: z.string(),
    temperature: z.number(),
    votes: z.number(),
  }),
  text: z.string().optional(),
});

class HttpError extends Error {
  constructor(
    readonly statusCode: number,
    readonly code: string,
  ) {
    super(code);
  }
}

/** Host ヘッダーから、ポートを除いたホスト名を取り出す */
function hostnameOf(host: string | undefined): string | undefined {
  if (!host) return undefined;
  try {
    return new URL(`http://${host}`).hostname.toLowerCase();
  } catch {
    return undefined;
  }
}

/** 公開する仕事の形。入力(自分像・一行説明)は返さない */
function publicJob(job: Job) {
  return {
    id: job.id,
    status: job.status,
    createdAt: job.createdAt,
    ...(job.finishedAt ? { finishedAt: job.finishedAt } : {}),
    ...(job.result ? { result: job.result } : {}),
    ...(job.errorCode ? { errorCode: job.errorCode } : {}),
  };
}

function sendError(reply: FastifyReply, statusCode: number, code: string) {
  return reply.code(statusCode).send({ error: code });
}

export async function buildApp(options: AppOptions): Promise<FastifyInstance> {
  const { store, queue } = options;
  const now = options.now ?? (() => new Date());
  const allowedHosts = new Set(["127.0.0.1", "localhost", ...options.tailscaleHosts.map((h) => h.toLowerCase())]);
  const webOrigins = new Set(options.webOrigins ?? []);
  // 同じ id の受付が同時に来た時に、二重に登録しないため
  const accepting = new Set<string>();

  const app = Fastify({ logger: options.logger ?? false });

  // 悪意のある Web ページから PC 内のサーバーを操作されるのを防ぐ(6.2)
  app.addHook("onRequest", async (request, reply) => {
    const host = hostnameOf(request.headers.host);
    if (!host || !allowedHosts.has(host)) return sendError(reply, 403, "forbidden_host");
    const origin = request.headers.origin;
    // 設定した別のサイト(GitHub Pages など)からは、/api だけを呼べる。起点を完全に一致で比べる
    if (origin !== undefined && webOrigins.has(origin) && request.url.startsWith("/api/")) {
      reply.header("Access-Control-Allow-Origin", origin);
      reply.header("Vary", "Origin");
      if (request.method === "OPTIONS") {
        // 事前確認。Chrome のローカルネットワークの確認にも答える
        reply.header("Access-Control-Allow-Methods", "GET, POST, DELETE");
        reply.header("Access-Control-Allow-Headers", "Content-Type");
        reply.header("Access-Control-Allow-Private-Network", "true");
        reply.header("Access-Control-Max-Age", "600");
        return reply.code(204).send();
      }
      return;
    }
    if (origin !== undefined) {
      let originHost: string | undefined;
      try {
        originHost = new URL(origin).hostname.toLowerCase();
      } catch {
        originHost = undefined;
      }
      if (!originHost || !allowedHosts.has(originHost)) return sendError(reply, 403, "forbidden_origin");
    }
  });

  app.addHook("onSend", async (request, reply) => {
    if (request.url.startsWith("/api/")) reply.header("Cache-Control", "no-store");
  });

  app.setErrorHandler((error, _request, reply) => {
    if (error instanceof HttpError) return sendError(reply, error.statusCode, error.code);
    const status = typeof error === "object" && error !== null && "statusCode" in error ? Number(error.statusCode) : 500;
    const code = typeof error === "object" && error !== null && "code" in error ? String(error.code) : "";
    if (code === "FST_REQ_FILE_TOO_LARGE") return sendError(reply, 413, "image_unreadable");
    if (status >= 400 && status < 500) return sendError(reply, status, "invalid_input");
    app.log.error(`予期しない失敗: ${error instanceof Error ? error.name : typeof error}`);
    return sendError(reply, 500, "internal");
  });

  await app.register(multipart, {
    limits: { fileSize: MAX_IMAGE_BYTES, files: 1, fields: 4, fieldSize: 64 * 1024, parts: 6 },
    throwFileSizeLimit: true,
  });

  app.get("/api/health", async () => options.health());

  app.get<{ Params: { id: string } }>("/api/judgements/:id", async (request, reply) => {
    const { id } = request.params;
    if (!UUID_PATTERN.test(id)) return sendError(reply, 400, "invalid_id");
    const job = await store.get(id.toLowerCase());
    if (!job) return sendError(reply, 404, "not_found");
    return publicJob(job);
  });

  // Web が結果を受け取ったら呼ぶ。終わった仕事の記録(結果)を消し、PC に残さない。
  // 受け取られなかった記録は、今まで通り RETENTION_DAYS 日で消える。
  // まだ終わっていない仕事は消さない(判定の途中で消えると、結果がどこにも届かないため)
  app.delete<{ Params: { id: string } }>("/api/judgements/:id", async (request, reply) => {
    const { id } = request.params;
    if (!UUID_PATTERN.test(id)) return sendError(reply, 400, "invalid_id");
    const key = id.toLowerCase();
    if (accepting.has(key)) return sendError(reply, 409, "not_finished");
    const job = await store.get(key);
    if (job && job.status !== "done" && job.status !== "error") return sendError(reply, 409, "not_finished");
    if (job) {
      await store.remove(key);
      await store.removeImage(key);
    }
    return reply.code(204).send();
  });

  app.post("/api/judgements", async (request, reply) => {
    if (!request.isMultipart()) throw new HttpError(400, "invalid_input");

    let metaText: string | undefined;
    let image: Uint8Array | undefined;
    for await (const part of request.parts()) {
      if (part.type === "file") {
        if (part.fieldname !== "image" || image !== undefined) throw new HttpError(400, "invalid_input");
        // 送られてきたファイル名は使わない
        image = new Uint8Array(await part.toBuffer());
      } else if (part.fieldname === "meta" && typeof part.value === "string" && metaText === undefined) {
        metaText = part.value;
      } else {
        throw new HttpError(400, "invalid_input");
      }
    }
    if (metaText === undefined) throw new HttpError(400, "invalid_input");

    let metaRaw: unknown;
    try {
      metaRaw = JSON.parse(metaText);
    } catch {
      throw new HttpError(400, "invalid_input");
    }
    // id だけは先に確かめる(UUID の形だけを受け付け、保存名に使う)
    const idCheck = z.object({ id: z.string().regex(UUID_PATTERN) }).safeParse(metaRaw);
    if (!idCheck.success) throw new HttpError(400, "invalid_id");
    const meta = metaSchema.safeParse(metaRaw);
    if (!meta.success) throw new HttpError(400, "invalid_input");
    const id = meta.data.id.toLowerCase();

    // 同じ id が再送されたら、新しく実行せず今の状態を返す
    const existing = await store.get(id);
    if (existing) return reply.code(200).send({ id, status: existing.status });
    if (accepting.has(id)) return reply.code(200).send({ id, status: "queued" });
    accepting.add(id);
    try {
      const { config, text } = meta.data;
      const isPhoto = config.evidence === "photo";
      if (isPhoto && image === undefined) throw new HttpError(400, "invalid_input");
      if (!isPhoto && image !== undefined) throw new HttpError(400, "invalid_input");

      let input;
      try {
        input = parseJudgeInput({
          evidence: isPhoto ? { kind: "photo", image } : { kind: "text", text },
          criterion: config.criterion,
          selfImage: config.selfImage,
          temperature: config.temperature,
          votes: config.votes,
        });
      } catch (error) {
        if (error instanceof JudgeError) throw new HttpError(400, error.code);
        throw error;
      }

      let imageType: "image/jpeg" | "image/png" | undefined;
      if (input.evidence.kind === "photo") {
        try {
          imageType = checkImage(input.evidence.image);
        } catch (error) {
          if (error instanceof JudgeError) throw new HttpError(400, error.code);
          throw error;
        }
        await store.saveImage(id, imageType, input.evidence.image);
      }

      const at = now().toISOString();
      const job: Job = {
        id,
        status: "queued",
        createdAt: at,
        updatedAt: at,
        attempts: 0,
        input: {
          evidence: input.evidence.kind,
          ...(input.evidence.kind === "text" ? { text: input.evidence.text } : {}),
          ...(imageType ? { imageType } : {}),
          criterion: input.criterion,
          selfImage: input.selfImage,
          temperature: input.temperature,
          votes: input.votes,
        },
      };
      try {
        await store.save(job);
      } catch (error) {
        await store.removeImage(id);
        throw error;
      }
      queue.enqueue(id);
      return reply.code(202).send({ id, status: job.status });
    } finally {
      accepting.delete(id);
    }
  });

  // 既存アプリの画面を、公開版と同じ /SystematizingEffort/ で配信する(6.1)
  const distDir = options.distDir;
  const hasDist = distDir !== undefined && existsSync(path.join(distDir, "index.html"));
  if (hasDist) {
    await app.register(fastifyStatic, { root: distDir, prefix: BASE_PATH, index: "index.html" });
  }
  app.get("/", async (_request, reply) => reply.redirect(BASE_PATH, 302));
  app.get(BASE_PATH.slice(0, -1), async (_request, reply) => reply.redirect(BASE_PATH, 302));

  app.setNotFoundHandler(async (request, reply) => {
    const pathname = request.url.split("?")[0] ?? "";
    // このパスの下で存在しないファイルが開かれたら index.html を返す(画面の中の行き先として扱う)
    if (hasDist && (request.method === "GET" || request.method === "HEAD") && pathname.startsWith(BASE_PATH)) {
      return reply.code(200).sendFile("index.html");
    }
    return sendError(reply, 404, "not_found");
  });

  return app;
}
