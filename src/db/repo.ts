import { diffDays, toLocalDate } from "../domain/dates";
import { exportDataSchema } from "../domain/exportSchema";
import type {
  Countermeasure,
  FinalVerdict,
  Habit,
  HabitStatus,
  Judgement,
  JudgementStatus,
  LocalDate,
  WeeklyCheck,
} from "../domain/types";
import type { AppDatabase } from "./db";
import { db as defaultDb } from "./db";

function assertDateInRange(date: LocalDate, today: LocalDate): void {
  const diff = diffDays(today, date);
  if (diff < 0 || diff > 3) {
    throw new Error(`日付 ${date} は記録可能範囲外です`);
  }
}

function getToday(): LocalDate {
  return toLocalDate(new Date());
}

export async function recordDone(
  habitId: string,
  date: LocalDate,
  amount?: number,
  db: AppDatabase = defaultDb,
): Promise<void> {
  const today = getToday();
  assertDateInRange(date, today);

  const habit = await db.habits.get(habitId);
  if (!habit) throw new Error(`習慣 ${habitId} が見つかりません`);

  const existing = await db.logs
    .where("[habitId+date]")
    .equals([habitId, date])
    .first();

  const effectiveAmount = amount ?? habit.amount;

  if (existing) {
    if (existing.done) {
      // 人が手を加えた記録は、手で付けた記録として扱う(judgementId を消す)
      await db.logs.update(existing.id, {
        amount: existing.amount + effectiveAmount,
        recordedAt: new Date().toISOString(),
        judgementId: undefined,
      });
    } else {
      await db.logs.update(existing.id, {
        done: true,
        amount: effectiveAmount,
        reasonTagIds: [],
        recordedAt: new Date().toISOString(),
        judgementId: undefined,
      });
    }
  } else {
    await db.logs.add({
      id: crypto.randomUUID(),
      habitId,
      date,
      done: true,
      amount: effectiveAmount,
      reasonTagIds: [],
      recordedAt: new Date().toISOString(),
    });
  }
}

export async function undoLog(
  habitId: string,
  date: LocalDate,
  db: AppDatabase = defaultDb,
): Promise<void> {
  const existing = await db.logs
    .where("[habitId+date]")
    .equals([habitId, date])
    .first();
  if (existing) {
    await db.logs.delete(existing.id);
  }
}

export async function recordMissed(
  habitId: string,
  date: LocalDate,
  reasonTagIds: string[],
  memo?: string,
  db: AppDatabase = defaultDb,
): Promise<void> {
  const today = getToday();
  assertDateInRange(date, today);

  const existing = await db.logs
    .where("[habitId+date]")
    .equals([habitId, date])
    .first();

  if (existing) {
    await db.logs.update(existing.id, {
      done: false,
      amount: 0,
      reasonTagIds,
      memo,
      recordedAt: new Date().toISOString(),
      judgementId: undefined,
    });
  } else {
    await db.logs.add({
      id: crypto.randomUUID(),
      habitId,
      date,
      done: false,
      amount: 0,
      reasonTagIds,
      memo,
      recordedAt: new Date().toISOString(),
    });
  }
}

export async function saveHabit(
  habit: Habit,
  db: AppDatabase = defaultDb,
): Promise<void> {
  const existing = await db.habits.get(habit.id);
  if (existing && existing.amount !== habit.amount) {
    habit = { ...habit, amountChangedOn: getToday() };
  }
  await db.habits.put(habit);
}

/**
 * 習慣を削除する(利用者の依頼で足した。SPEC にはない)。元に戻せない。
 * その習慣の記録・週次チェック・対策・AI審判の結果も1つのトランザクションで消す。
 * 理由のタグと設定は習慣どうしで共有なので消さない
 */
export async function deleteHabit(habitId: string, db: AppDatabase = defaultDb): Promise<void> {
  await db.transaction(
    "rw",
    [db.habits, db.logs, db.weeklyChecks, db.countermeasures, db.judgements],
    async () => {
      await db.logs.where("habitId").equals(habitId).delete();
      await db.weeklyChecks.where("habitId").equals(habitId).delete();
      await db.countermeasures.where("habitId").equals(habitId).delete();
      await db.judgements.where("habitId").equals(habitId).delete();
      await db.habits.delete(habitId);
    },
  );
}

export async function setHabitStatus(
  habitId: string,
  status: HabitStatus,
  note?: string,
  db: AppDatabase = defaultDb,
): Promise<void> {
  const today = getToday();
  const updates: Partial<Habit> = { status };

  if (status === "graduated" || status === "ended") {
    updates.endedOn = today;
    if (note) updates.endNote = note;
  } else if (status === "active") {
    updates.endedOn = undefined;
    updates.endNote = undefined;
  }

  await db.habits.update(habitId, updates);
}

export async function saveWeeklyCheck(
  check: WeeklyCheck,
  db: AppDatabase = defaultDb,
): Promise<void> {
  await db.weeklyChecks.put(check);

  if (check.review?.decision === "end") {
    await setHabitStatus(check.habitId, "ended", undefined, db);
  }
}

export async function saveCountermeasure(
  cm: Countermeasure,
  db: AppDatabase = defaultDb,
): Promise<void> {
  await db.countermeasures.put(cm);
}

export async function exportAll(
  db: AppDatabase = defaultDb,
): Promise<string> {
  const [habits, logs, reasonTags, weeklyChecks, countermeasures, settings, judgements] =
    await Promise.all([
      db.habits.toArray(),
      db.logs.toArray(),
      db.reasonTags.toArray(),
      db.weeklyChecks.toArray(),
      db.countermeasures.toArray(),
      db.settings.get("singleton"),
      db.judgements.toArray(),
    ]);

  const data = {
    app: "effort-system" as const,
    version: 2 as const,
    exportedAt: new Date().toISOString(),
    habits,
    logs,
    reasonTags,
    weeklyChecks,
    countermeasures,
    judgements,
    settings: settings ?? {
      id: "singleton" as const,
      showStreak: true,
      onboarded: false,
    },
  };

  await db.settings.put({
    ...(settings ?? { id: "singleton", showStreak: true, onboarded: false }),
    lastExportAt: data.exportedAt,
  });

  return JSON.stringify(data, null, 2);
}

export async function importAll(
  json: string,
  db: AppDatabase = defaultDb,
): Promise<{ success: boolean; error?: string }> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch {
    return { success: false, error: "JSONの形式が不正です" };
  }

  const result = exportDataSchema.safeParse(parsed);
  if (!result.success) {
    const issues = result.error.issues
      .map((i) => `${i.path.join(".")}: ${i.message}`)
      .join("; ");
    return { success: false, error: issues };
  }

  const data = result.data;

  await db.transaction(
    "rw",
    [
      db.habits,
      db.logs,
      db.reasonTags,
      db.weeklyChecks,
      db.countermeasures,
      db.settings,
      db.judgements,
    ],
    async () => {
      await Promise.all([
        db.habits.clear(),
        db.logs.clear(),
        db.reasonTags.clear(),
        db.weeklyChecks.clear(),
        db.countermeasures.clear(),
        db.settings.clear(),
        db.judgements.clear(),
      ]);

      await Promise.all([
        db.habits.bulkAdd(data.habits),
        db.logs.bulkAdd(data.logs),
        db.reasonTags.bulkAdd(data.reasonTags),
        db.weeklyChecks.bulkAdd(data.weeklyChecks),
        db.countermeasures.bulkAdd(data.countermeasures),
        db.settings.put(data.settings),
        db.judgements.bulkAdd(data.judgements),
      ]);
    },
  );

  return { success: true };
}

// ---- AI審判(JUDGE_SPEC 8.4) ----

/** 判定の最終結果。利用者が直した結果を優先し、AI の判定は上書きしない */
export function finalVerdictOf(j: Judgement): FinalVerdict | undefined {
  return j.userVerdict ?? j.aiVerdict;
}

/**
 * 判定の結果を記録に反映する。1つのトランザクションで処理する。
 * 最終結果が appliedVerdict と同じなら何もしない(同じ結果を2回反映しても量を増やさない)。
 * recordDone は使わない(量を足す作りで、3日より前の日付ではエラーになるため)
 */
export async function applyJudgement(judgementId: string, db: AppDatabase = defaultDb): Promise<void> {
  await db.transaction("rw", [db.judgements, db.logs], async () => {
    const j = await db.judgements.get(judgementId);
    if (!j) return;
    const verdict = finalVerdictOf(j);
    if (verdict === undefined || verdict === j.appliedVerdict) return;

    const existing = await db.logs.where("[habitId+date]").equals([j.habitId, j.date]).first();
    let previousLog = j.previousLog;

    if (verdict === "clear") {
      if (!existing) {
        await db.logs.add({
          id: crypto.randomUUID(),
          habitId: j.habitId,
          date: j.date,
          done: true,
          amount: j.amountSnapshot,
          reasonTagIds: [],
          recordedAt: new Date().toISOString(),
          judgementId: j.id,
        });
      } else if (!existing.done) {
        // 「記録なし」の理由を上書きする。「まだ」に直した時に戻せるよう、元の記録を残す
        previousLog = existing;
        await db.logs.put({
          ...existing,
          done: true,
          amount: j.amountSnapshot,
          reasonTagIds: [],
          memo: undefined,
          recordedAt: new Date().toISOString(),
          judgementId: j.id,
        });
      }
      // done: true の記録があれば何もしない
    } else if (verdict === "not_clear") {
      if (existing && existing.judgementId === j.id) {
        if (previousLog) {
          await db.logs.put(previousLog);
          previousLog = undefined;
        } else {
          await db.logs.delete(existing.id);
        }
      }
    }
    // undecided では何もしない

    await db.judgements.update(j.id, { appliedVerdict: verdict, previousLog });
  });
}

/**
 * 利用者が判定を直す。画面からは呼ばない(AI審判の習慣は AI の判定だけで記録するため)。
 * 以前の版で直した記録(userVerdict)を正しく扱えることを確かめるテストで使う
 */
export async function setUserVerdict(
  judgementId: string,
  verdict: "clear" | "not_clear",
  db: AppDatabase = defaultDb,
): Promise<void> {
  await db.judgements.update(judgementId, { userVerdict: verdict });
  await applyJudgement(judgementId, db);
}

const PENDING_STATUSES = new Set<JudgementStatus>(["sending", "queued", "running"]);

/** 確認中(sending / queued / running)の判定がある「習慣id:日付」 */
export function pendingJudgementKeys(judgements: Judgement[]): Set<string> {
  return new Set(judgements.filter((j) => PENDING_STATUSES.has(j.status)).map((j) => `${j.habitId}:${j.date}`));
}
