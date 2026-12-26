// 順番待ちと実行(JUDGE_SPEC 6.3)。1列で、同時に実行するのは1件だけ
import { JudgeError, type JudgeInput, type JudgeOutput } from "../judge/types.js";
import { imageFileId, type Job, type JobStore } from "./store.js";

/** runJudge を server から呼ぶ形。テストでは偽物に差し替える */
export type JudgeFn = (input: JudgeInput) => Promise<JudgeOutput>;

/** 完了した仕事の記録を残す日数 */
export const RETENTION_DAYS = 30;
/** 起動時に running のまま残っていた仕事をやり直す上限(最初の実行を含めた回数) */
export const MAX_ATTEMPTS = 2;

export interface QueueLogger {
  info(message: string): void;
  error(message: string): void;
}

const silentLogger: QueueLogger = { info: () => {}, error: () => {} };

export interface JobQueueOptions {
  store: JobStore;
  judge: JudgeFn;
  logger?: QueueLogger;
  now?: () => Date;
}

export class JobQueue {
  private readonly store: JobStore;
  private readonly judge: JudgeFn;
  private readonly logger: QueueLogger;
  private readonly now: () => Date;
  private readonly waiting: string[] = [];
  private running = false;
  private idleResolvers: (() => void)[] = [];

  constructor(options: JobQueueOptions) {
    this.store = options.store;
    this.judge = options.judge;
    this.logger = options.logger ?? silentLogger;
    this.now = options.now ?? (() => new Date());
  }

  private timestamp(): string {
    return this.now().toISOString();
  }

  /** 仕事を順番待ちに入れる。すでに入っていれば何もしない */
  enqueue(id: string): void {
    if (!this.waiting.includes(id)) this.waiting.push(id);
    void this.drain();
  }

  /** 待っている仕事と実行中の仕事がなくなるまで待つ(テストと終了処理のため) */
  whenIdle(): Promise<void> {
    if (!this.running && this.waiting.length === 0) return Promise.resolve();
    return new Promise((resolve) => this.idleResolvers.push(resolve));
  }

  private async drain(): Promise<void> {
    if (this.running) return;
    this.running = true;
    try {
      for (let id = this.waiting.shift(); id !== undefined; id = this.waiting.shift()) {
        // 1件の失敗でサーバー全体を止めない。例外は1件ごとに受け止め、次の仕事へ進む
        try {
          await this.runOne(id);
        } catch (error) {
          this.logger.error(`仕事 ${id} の処理中に予期しない失敗: ${errorName(error)}`);
        }
      }
    } finally {
      this.running = false;
      const resolvers = this.idleResolvers;
      this.idleResolvers = [];
      for (const r of resolvers) r();
    }
  }

  private async runOne(id: string): Promise<void> {
    const job = await this.store.get(id);
    if (!job || job.status !== "queued") return;
    try {
      if (!job.input) throw new JudgeError("internal", "仕事に入力がありません");
      const started: Job = { ...job, status: "running", attempts: job.attempts + 1, updatedAt: this.timestamp() };
      await this.store.save(started);
      this.logger.info(`仕事 ${id} を開始(${started.attempts}回目)`);

      const input = job.input;
      const judgeInput: JudgeInput = {
        evidence:
          input.evidence === "photo"
            ? { kind: "photo", image: await this.store.readImage(id, input.imageType ?? "image/jpeg") }
            : { kind: "text", text: input.text ?? "" },
        criterion: input.criterion,
        selfImage: input.selfImage,
        temperature: input.temperature,
        votes: input.votes,
      };
      const result = await this.judge(judgeInput);
      await this.finish(started, { status: "done", result });
      this.logger.info(`仕事 ${id} が完了: ${result.verdict}`);
    } catch (error) {
      const code = error instanceof JudgeError ? error.code : "internal";
      const latest = (await this.store.get(id).catch(() => undefined)) ?? job;
      await this.finish(latest, { status: "error", errorCode: code });
      this.logger.error(`仕事 ${id} が失敗: ${code}${code === "internal" ? ` (${errorName(error)})` : ""}`);
    } finally {
      // 写真は、判定が終わったら成功でも失敗でも削除する
      await this.store.removeImage(id);
    }
  }

  /** 終わった仕事を保存する。入力(自分像・一行説明)は残さない */
  private async finish(job: Job, patch: Pick<Job, "status"> & Partial<Job>): Promise<void> {
    const at = this.timestamp();
    const { input: _input, ...rest } = job;
    void _input;
    await this.store.save({ ...rest, ...patch, updatedAt: at, finishedAt: at });
  }

  /**
   * 起動時の後片付け。
   * - running のまま残った仕事は1回だけやり直す。2回目も中断されていたら error(interrupted)
   * - queued の仕事は受け付けた順に順番待ちへ戻す
   * - 対応する仕事のない写真や、終わった仕事の写真、書きかけの一時ファイルを消す
   * - 完了から30日を過ぎた仕事の記録を消す
   */
  async recover(): Promise<void> {
    const jobs = await this.store.list();
    const toQueue: Job[] = [];
    for (const job of jobs) {
      if (job.status === "running") {
        if (job.attempts >= MAX_ATTEMPTS) {
          await this.finish(job, { status: "error", errorCode: "interrupted" });
          await this.store.removeImage(job.id);
          this.logger.error(`仕事 ${job.id} は2回中断されたので失敗にした`);
        } else {
          const requeued: Job = { ...job, status: "queued", updatedAt: this.timestamp() };
          await this.store.save(requeued);
          toQueue.push(requeued);
          this.logger.info(`仕事 ${job.id} は中断されていたのでやり直す`);
        }
      } else if (job.status === "queued") {
        toQueue.push(job);
      }
    }
    await this.removeOrphanImages();
    await this.removeExpired();
    toQueue.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    for (const job of toQueue) this.enqueue(job.id);
  }

  /** 対応する待ち中の仕事がない写真を消す */
  async removeOrphanImages(): Promise<void> {
    const pending = new Set(
      (await this.store.list()).filter((j) => j.status === "queued" || j.status === "running").map((j) => j.id),
    );
    for (const name of await this.store.listImageFiles()) {
      const id = imageFileId(name);
      if (id === undefined || !pending.has(id)) await this.store.removeImageFile(name);
    }
  }

  /** 完了から RETENTION_DAYS 日を過ぎた仕事の記録を消す */
  async removeExpired(): Promise<void> {
    const limit = this.now().getTime() - RETENTION_DAYS * 24 * 60 * 60 * 1000;
    for (const job of await this.store.list()) {
      if ((job.status === "done" || job.status === "error") && job.finishedAt) {
        if (Date.parse(job.finishedAt) < limit) await this.store.remove(job.id);
      }
    }
  }
}

/** ログには例外の種類と、ファイル操作の code(EPERM など)だけを書く(写真の中身や文が混ざらないように) */
function errorName(error: unknown): string {
  if (!(error instanceof Error)) return typeof error;
  const code = "code" in error && typeof error.code === "string" ? ` ${error.code}` : "";
  return `${error.name}${code}`;
}
