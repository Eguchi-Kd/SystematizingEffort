// 提出と状態の取得(JUDGE_SPEC 8.2, 8.5)。結果が届いたら記録に反映する
import { db as defaultDb, type AppDatabase } from "../db/db";
import { applyJudgement } from "../db/repo";
import { toLocalDate } from "../domain/dates";
import type { Habit, Judgement, VoteCounts } from "../domain/types";
import {
  acknowledgeJudgement,
  type Evidence,
  type FetchFn,
  getJudgement,
  type ServerJob,
  submitJudgement,
} from "./api";

export interface SyncDeps {
  db?: AppDatabase;
  fetchFn?: FetchFn;
  now?: () => Date;
}

/**
 * 送信に失敗した提出の証拠を、同じ id で再送できるようにメモリに置く。
 * 写真はブラウザの DB に保存しないので、画面を閉じると失われる(JUDGE_SPEC 3.2, 8.5)。
 * 写真も文章も、習慣ごとに最新の1つだけ残す(送れないまま提出し続けても、メモリにたまらないように)。
 * 新しい提出が送れなかった時と、新しい提出が PC に届いた時に、同じ習慣の前のものを手放す
 */
const unsent = new Map<string, { habitId: string; evidence: Evidence }>();

export function canResend(judgementId: string): boolean {
  return unsent.has(judgementId);
}

function countVotes(votes: { verdict: string }[]): VoteCounts {
  const c = { clear: 0, notClear: 0, unsure: 0, invalid: 0 };
  for (const v of votes) {
    if (v.verdict === "clear") c.clear++;
    else if (v.verdict === "not_clear") c.notClear++;
    else if (v.verdict === "unsure") c.unsure++;
    else c.invalid++;
  }
  return c;
}

/**
 * 同じ習慣の、前に送れなかった提出を手放す。再送できなくなるので、確認中のまま残さず再提出を促す
 */
async function dropOlderUnsent(judgement: Judgement, db: AppDatabase): Promise<void> {
  for (const [id, entry] of unsent) {
    if (id !== judgement.id && entry.habitId === judgement.habitId) {
      unsent.delete(id);
      await db.judgements.update(id, { status: "error", errorCode: "upload_lost" });
    }
  }
}

async function send(
  judgement: Judgement,
  evidence: Evidence,
  db: AppDatabase,
  fetchFn?: FetchFn,
): Promise<void> {
  const result = await submitJudgement(
    judgement.id,
    judgement.configSnapshot,
    evidence,
    fetchFn,
  );
  if (result.kind === "unreachable") {
    await dropOlderUnsent(judgement, db);
    unsent.set(judgement.id, { habitId: judgement.habitId, evidence });
    await db.judgements.update(judgement.id, {
      status: "sending",
      errorCode: "send_failed",
    });
    return;
  }
  unsent.delete(judgement.id);
  if (result.kind === "rejected") {
    await db.judgements.update(judgement.id, {
      status: "error",
      errorCode: result.code,
    });
    return;
  }
  await db.judgements.update(judgement.id, {
    status: result.status,
    errorCode: undefined,
  });
  // 新しい提出が PC に届いたので、同じ習慣の前に送れなかったものは要らない。
  // PC に断られた時は手放さない(送り直せる方を残す)
  await dropOlderUnsent(judgement, db);
}

/** 提出する。日付は提出時に決め、日付をまたいで結果が届いても提出した日の記録にする */
export async function submit(
  habit: Habit,
  evidence: Evidence,
  deps: SyncDeps = {},
): Promise<Judgement> {
  const db = deps.db ?? defaultDb;
  const now = (deps.now ?? (() => new Date()))();
  if (!habit.judge?.enabled) throw new Error("この習慣は AI審判を使いません");
  const judgement: Judgement = {
    id: crypto.randomUUID(),
    habitId: habit.id,
    date: toLocalDate(now),
    submittedAt: now.toISOString(),
    status: "sending",
    configSnapshot: { ...habit.judge },
    amountSnapshot: habit.amount,
  };
  await db.judgements.add(judgement);
  await send(judgement, evidence, db, deps.fetchFn);
  return judgement;
}

/** 送信に失敗した提出を、同じ id で送り直す。証拠がメモリにない(画面を閉じた)なら false */
export async function resend(
  judgementId: string,
  deps: SyncDeps = {},
): Promise<boolean> {
  const db = deps.db ?? defaultDb;
  const evidence = unsent.get(judgementId)?.evidence;
  const judgement = await db.judgements.get(judgementId);
  if (!evidence || !judgement || judgement.status !== "sending") return false;
  await send(judgement, evidence, db, deps.fetchFn);
  return true;
}

async function applyServerJob(
  judgement: Judgement,
  job: ServerJob,
  db: AppDatabase,
  fetchFn?: FetchFn,
): Promise<void> {
  if (job.status === "done" && job.result) {
    await db.judgements.update(judgement.id, {
      status: "done",
      aiVerdict: job.result.verdict,
      reason: job.result.reason,
      reflection: job.result.reflection,
      votes: countVotes(job.result.votes),
      errorCode: undefined,
    });
    await applyJudgement(judgement.id, db);
  } else if (job.status === "error") {
    await db.judgements.update(judgement.id, {
      status: "error",
      errorCode: job.errorCode ?? "internal",
    });
  } else if (job.status !== judgement.status) {
    await db.judgements.update(judgement.id, { status: job.status });
  }
  // 終わった結果をこの端末に保存できたら、PC の分を消してもらう(PC に結果を残さないため)。
  // 保存の後に呼ぶ。保存に失敗した時に、PC の結果だけ消えるのを防ぐ
  if (job.status === "done" || job.status === "error") {
    await acknowledgeJudgement(judgement.id, fetchFn);
  }
}

export type SyncOutcome = "ok" | "unreachable";

/**
 * 未完了の判定の状態を取りに行き、結果が届いたら反映する。
 * includeSending は、アプリを開いた時だけ true にする。sending のまま残っていて bridge に同じ id がなければ、
 * upload_lost にして再提出を促す(送信中の提出を、届く前に失敗扱いにしないため)
 */
export async function syncPending(
  options: { includeSending: boolean },
  deps: SyncDeps = {},
): Promise<SyncOutcome> {
  const db = deps.db ?? defaultDb;
  const statuses = options.includeSending
    ? ["sending", "queued", "running"]
    : ["queued", "running"];
  const pending = await db.judgements.where("status").anyOf(statuses).toArray();
  let outcome: SyncOutcome = "ok";
  for (const judgement of pending) {
    if (judgement.status === "sending" && unsent.has(judgement.id)) continue;
    const got = await getJudgement(judgement.id, deps.fetchFn);
    if (got.kind === "unreachable") {
      outcome = "unreachable";
      // PCにつながらない時は、提出内容の状態を消さない
      break;
    }
    if (got.kind === "not_found") {
      await db.judgements.update(judgement.id, {
        status: "error",
        errorCode: judgement.status === "sending" ? "upload_lost" : "lost",
      });
      continue;
    }
    await applyServerJob(judgement, got.job, db, deps.fetchFn);
  }
  return outcome;
}

/** テストのために、メモリ上の未送信の証拠を消す */
export function clearUnsentForTest(): void {
  unsent.clear();
}
