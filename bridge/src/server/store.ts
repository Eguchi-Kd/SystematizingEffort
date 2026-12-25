// 仕事の状態と写真の保存(JUDGE_SPEC 6.3)。状態は data/jobs/{id}.json、写真は data/images/{id}.jpg|png
import { randomUUID } from "node:crypto";
import { mkdir, readdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import type { JudgeOutput } from "../judge/types.js";

export type JobStatus = "queued" | "running" | "done" | "error";
export type ImageType = "image/jpeg" | "image/png";

/** 判定に必要な入力。仕事が終わったら消す(自分像や一行説明を残さないため) */
export interface JobInput {
  evidence: "photo" | "text";
  text?: string;
  imageType?: ImageType;
  criterion: string;
  selfImage: string;
  temperature: number;
  votes: 1 | 3 | 5;
}

export interface Job {
  id: string;
  status: JobStatus;
  createdAt: string;
  updatedAt: string;
  /** 実行を始めた回数。起動時のやり直しの判断に使う */
  attempts: number;
  input?: JobInput;
  result?: JudgeOutput;
  errorCode?: string;
  finishedAt?: string;
}

export const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const verdictSchema = z.enum(["clear", "not_clear", "unsure", "invalid"]);
const jobSchema = z.object({
  id: z.string().regex(UUID_PATTERN),
  status: z.enum(["queued", "running", "done", "error"]),
  createdAt: z.string(),
  updatedAt: z.string(),
  attempts: z.number().int().min(0),
  input: z
    .object({
      evidence: z.enum(["photo", "text"]),
      text: z.string().optional(),
      imageType: z.enum(["image/jpeg", "image/png"]).optional(),
      criterion: z.string(),
      selfImage: z.string(),
      temperature: z.number(),
      votes: z.union([z.literal(1), z.literal(3), z.literal(5)]),
    })
    .optional(),
  result: z
    .object({
      verdict: z.enum(["clear", "not_clear", "undecided"]),
      reason: z.string(),
      reflection: z.string(),
      votes: z.array(
        z.object({ verdict: verdictSchema, observation: z.string(), reason: z.string(), elapsedMs: z.number() }),
      ),
      elapsedMs: z.number(),
    })
    .optional(),
  errorCode: z.string().optional(),
  finishedAt: z.string().optional(),
});

const IMAGE_EXT: Record<ImageType, string> = { "image/jpeg": ".jpg", "image/png": ".png" };
const IMAGE_TYPES: ImageType[] = ["image/jpeg", "image/png"];

// Windows では、書いた直後のファイルをウイルス対策などが一時的に開いていて、
// 削除や名前の変更が EPERM / EBUSY で失敗することがある。少し待って何度か試す
const RM_OPTIONS = { force: true, maxRetries: 5, retryDelay: 50 } as const;
const RETRY_CODES = new Set(["EPERM", "EBUSY", "EACCES"]);

async function removeFile(file: string): Promise<void> {
  await rm(file, RM_OPTIONS);
}

async function renameWithRetry(from: string, to: string): Promise<void> {
  for (let attempt = 1; ; attempt++) {
    try {
      await rename(from, to);
      return;
    } catch (error) {
      const code = error instanceof Error && "code" in error ? String(error.code) : "";
      if (attempt >= 5 || !RETRY_CODES.has(code)) throw error;
      await new Promise((r) => setTimeout(r, 50 * attempt));
    }
  }
}

export class JobStore {
  readonly jobsDir: string;
  readonly imagesDir: string;

  constructor(dataDir: string) {
    this.jobsDir = path.join(dataDir, "jobs");
    this.imagesDir = path.join(dataDir, "images");
  }

  async init(): Promise<void> {
    await mkdir(this.jobsDir, { recursive: true });
    await mkdir(this.imagesDir, { recursive: true });
  }

  private jobPath(id: string): string {
    if (!UUID_PATTERN.test(id)) throw new Error("仕事の id が UUID ではありません");
    return path.join(this.jobsDir, `${id.toLowerCase()}.json`);
  }

  private imagePath(id: string, type: ImageType): string {
    if (!UUID_PATTERN.test(id)) throw new Error("仕事の id が UUID ではありません");
    return path.join(this.imagesDir, `${id.toLowerCase()}${IMAGE_EXT[type]}`);
  }

  /** 一時ファイルに書いてから名前を変え、途中で切れたファイルを残さない */
  private async writeAtomic(file: string, data: string | Uint8Array): Promise<void> {
    const tmp = `${file}.${randomUUID()}.tmp`;
    try {
      await writeFile(tmp, data);
      await renameWithRetry(tmp, file);
    } catch (error) {
      await removeFile(tmp);
      throw error;
    }
  }

  async get(id: string): Promise<Job | undefined> {
    let text: string;
    try {
      text = await readFile(this.jobPath(id), "utf8");
    } catch (error) {
      if (isNotFound(error)) return undefined;
      throw error;
    }
    const parsed = jobSchema.safeParse(JSON.parse(text));
    if (!parsed.success) throw new Error(`仕事のファイルが壊れています: ${id}`);
    return parsed.data;
  }

  async save(job: Job): Promise<void> {
    await this.writeAtomic(this.jobPath(job.id), JSON.stringify(job, null, 2));
  }

  async remove(id: string): Promise<void> {
    await removeFile(this.jobPath(id));
  }

  /** 読めた仕事をすべて返す。壊れたファイルは飛ばす */
  async list(): Promise<Job[]> {
    const jobs: Job[] = [];
    for (const name of await readdir(this.jobsDir)) {
      const id = name.endsWith(".json") ? name.slice(0, -5) : "";
      if (!UUID_PATTERN.test(id)) continue;
      try {
        const job = await this.get(id);
        if (job) jobs.push(job);
      } catch {
        // 壊れたファイルは使わない
      }
    }
    return jobs;
  }

  async saveImage(id: string, type: ImageType, image: Uint8Array): Promise<void> {
    await this.writeAtomic(this.imagePath(id, type), image);
  }

  async readImage(id: string, type: ImageType): Promise<Uint8Array> {
    return new Uint8Array(await readFile(this.imagePath(id, type)));
  }

  /** その仕事の写真を消す(形式が分からなくても両方消す) */
  async removeImage(id: string): Promise<void> {
    await Promise.all(IMAGE_TYPES.map((t) => removeFile(this.imagePath(id, t))));
  }

  /** 写真フォルダにあるファイル名(一時ファイルも含む) */
  async listImageFiles(): Promise<string[]> {
    return readdir(this.imagesDir);
  }

  async removeImageFile(name: string): Promise<void> {
    if (name.includes("/") || name.includes("\\") || name === "." || name === "..") return;
    await removeFile(path.join(this.imagesDir, name));
  }
}

/** 写真のファイル名から仕事の id を取り出す。形が違えば undefined */
export function imageFileId(name: string): string | undefined {
  const m = /^([0-9a-f-]{36})\.(jpg|png)$/i.exec(name);
  return m?.[1] && UUID_PATTERN.test(m[1]) ? m[1].toLowerCase() : undefined;
}

function isNotFound(error: unknown): boolean {
  return error instanceof Error && "code" in error && error.code === "ENOENT";
}
