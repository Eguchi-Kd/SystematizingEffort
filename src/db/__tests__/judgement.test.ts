import Dexie from "dexie";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { addDays, toLocalDate } from "../../domain/dates";
import { pendingReasonPrompts } from "../../domain/reasons";
import type { Habit, JudgeConfig, Judgement, Log } from "../../domain/types";
import { AppDatabase } from "../db";
import {
  applyJudgement,
  exportAll,
  importAll,
  pendingJudgementKeys,
  recordDone,
  recordMissed,
  setUserVerdict,
  undoLog,
} from "../repo";

let db: AppDatabase;
const today = () => toLocalDate(new Date());

const config: JudgeConfig = {
  enabled: true,
  evidence: "photo",
  criterion: "床に物が落ちていない",
  selfImage: "部屋をすぐ使える状態に保てる人",
  temperature: 0.7,
  votes: 3,
};

const habit: Habit = {
  id: "h1",
  kind: "build",
  name: "片付け",
  purpose: "",
  unit: "回",
  amount: 1,
  minAmount: 1,
  amountChangedOn: "2026-10-01",
  schedule: { days: [0, 1, 2, 3, 4, 5, 6], time: "20:00" },
  place: "自宅",
  how: "",
  status: "active",
  startedOn: "2026-10-01",
  createdAt: "2026-10-01T00:00:00+09:00",
  judge: config,
};

function judgement(patch: Partial<Judgement> = {}): Judgement {
  return {
    id: "j1",
    habitId: "h1",
    date: today(),
    submittedAt: new Date().toISOString(),
    status: "done",
    configSnapshot: config,
    amountSnapshot: 3,
    aiVerdict: "clear",
    ...patch,
  };
}

async function logOf(date = today()): Promise<Log | undefined> {
  return db.logs.where("[habitId+date]").equals(["h1", date]).first();
}

beforeEach(async () => {
  db = new AppDatabase(`test-${crypto.randomUUID()}`);
  await db.habits.add(habit);
});
afterEach(async () => {
  await db.delete();
});

describe("保存データの移行 (8.6)", () => {
  it("版1のデータベースから移行しても、習慣と記録が変わらない", async () => {
    const name = `test-v1-${crypto.randomUUID()}`;
    const v1 = new Dexie(name);
    v1.version(1).stores({
      habits: "id, status, startedOn",
      logs: "id, habitId, date, &[habitId+date]",
      reasonTags: "id",
      weeklyChecks: "id, habitId, weekStart, &[habitId+weekStart]",
      countermeasures: "id, habitId",
      settings: "id",
    });
    const { judge: _judge, ...v1Habit } = habit;
    void _judge;
    const v1Log: Log = {
      id: "l1",
      habitId: "h1",
      date: "2026-10-02",
      done: true,
      amount: 1,
      reasonTagIds: [],
      recordedAt: "2026-10-02T10:00:00Z",
    };
    await v1.table("habits").add(v1Habit);
    await v1.table("logs").add(v1Log);
    v1.close();

    const v2 = new AppDatabase(name);
    try {
      expect(await v2.habits.toArray()).toEqual([v1Habit]);
      expect(await v2.logs.toArray()).toEqual([v1Log]);
      expect(v2.verno).toBe(2);
      expect(await v2.judgements.count()).toBe(0);
    } finally {
      await v2.delete();
    }
  });
});

describe("書き出しと読み込み (8.6)", () => {
  it("書き出して読み込んでも、judge、judgementId、judgements が残る", async () => {
    await db.judgements.add(judgement({ previousLog: undefined }));
    await applyJudgement("j1", db);
    const json = await exportAll(db);
    expect(JSON.parse(json).version).toBe(2);

    const db2 = new AppDatabase(`test-import-${crypto.randomUUID()}`);
    try {
      expect(await importAll(json, db2)).toEqual({ success: true });
      expect((await db2.habits.get("h1"))?.judge).toEqual(config);
      const logs = await db2.logs.toArray();
      expect(logs[0]?.judgementId).toBe("j1");
      expect(await db2.judgements.toArray()).toEqual([
        expect.objectContaining({
          id: "j1",
          appliedVerdict: "clear",
          configSnapshot: config,
        }),
      ]);
    } finally {
      await db2.delete();
    }
  });

  it("版1の書き出しファイルを読み込める(judgements は空)", async () => {
    const { judge: _judge, ...v1Habit } = habit;
    void _judge;
    const v1File = {
      app: "effort-system",
      version: 1,
      exportedAt: "2026-10-03T00:00:00Z",
      habits: [v1Habit],
      logs: [],
      reasonTags: [],
      weeklyChecks: [],
      countermeasures: [],
      settings: { id: "singleton", showStreak: true, onboarded: true },
    };
    await db.judgements.add(judgement());
    expect(await importAll(JSON.stringify(v1File), db)).toEqual({
      success: true,
    });
    expect(await db.habits.toArray()).toEqual([v1Habit]);
    expect(await db.judgements.count()).toBe(0);
  });

  it("知らない版のファイルは読み込まず、何も変えない", async () => {
    const result = await importAll(
      JSON.stringify({ app: "effort-system", version: 3 }),
      db,
    );
    expect(result.success).toBe(false);
    expect(await db.habits.count()).toBe(1);
  });
});

describe("applyJudgement (8.4)", () => {
  it("clear で記録がなければ、提出時の量で記録を作り judgementId を入れる", async () => {
    await db.judgements.add(judgement());
    await applyJudgement("j1", db);
    expect(await logOf()).toMatchObject({
      done: true,
      amount: 3,
      judgementId: "j1",
    });
    expect((await db.judgements.get("j1"))?.appliedVerdict).toBe("clear");
  });

  it("同じ結果を2回反映しても、量が増えない", async () => {
    await db.judgements.add(judgement());
    await applyJudgement("j1", db);
    await applyJudgement("j1", db);
    expect(await db.logs.count()).toBe(1);
    expect((await logOf())?.amount).toBe(3);
  });

  it("手で「やった」を押した後に clear が届いても、量が増えない", async () => {
    await recordDone("h1", today(), undefined, db);
    await db.judgements.add(judgement());
    await applyJudgement("j1", db);
    const log = await logOf();
    expect(log).toMatchObject({ done: true, amount: 1 });
    expect(log?.judgementId).toBeUndefined();
  });

  it("理由付きの「記録なし」が clear で上書きされ、「まだ」に直すと元の理由ごと戻る", async () => {
    const date = addDays(today(), -1);
    await recordMissed("h1", date, ["tag-tired"], "眠かった", db);
    const original = await logOf(date);
    await db.judgements.add(judgement({ date }));
    await applyJudgement("j1", db);
    expect(await logOf(date)).toMatchObject({
      done: true,
      amount: 3,
      judgementId: "j1",
      reasonTagIds: [],
    });
    expect((await db.judgements.get("j1"))?.previousLog).toEqual(original);

    await setUserVerdict("j1", "not_clear", db);
    expect(await logOf(date)).toEqual(original);
    const j = await db.judgements.get("j1");
    expect(j).toMatchObject({
      aiVerdict: "clear",
      userVerdict: "not_clear",
      appliedVerdict: "not_clear",
    });
  });

  it("not_clear は、この判定が付けた記録だけを消す", async () => {
    await db.judgements.add(judgement());
    await applyJudgement("j1", db);
    await setUserVerdict("j1", "not_clear", db);
    expect(await logOf()).toBeUndefined();

    // 手で付けた記録は消さない
    await recordDone("h1", today(), undefined, db);
    await setUserVerdict("j1", "clear", db);
    await setUserVerdict("j1", "not_clear", db);
    expect(await logOf()).toMatchObject({ done: true, amount: 1 });
  });

  it("AI審判の記録を手で取り消した後、再び反映しても復活しない", async () => {
    await db.judgements.add(judgement());
    await applyJudgement("j1", db);
    await undoLog("h1", today(), db);
    // 状態の取得が同じ結果をもう一度書き込み、反映を呼んだ場合
    await db.judgements.update("j1", { status: "done", aiVerdict: "clear" });
    await applyJudgement("j1", db);
    expect(await logOf()).toBeUndefined();
  });

  it("5日前に提出した判定の結果が今日届いても、提出した日に反映される", async () => {
    const date = addDays(today(), -5);
    await db.judgements.add(judgement({ date }));
    await applyJudgement("j1", db);
    expect(await logOf(date)).toMatchObject({ done: true, judgementId: "j1" });
    expect(await logOf()).toBeUndefined();
  });

  it("undecided と、まだ結果のない判定では何もしない", async () => {
    await db.judgements.add(judgement({ aiVerdict: "undecided" }));
    await applyJudgement("j1", db);
    expect(await db.logs.count()).toBe(0);
    await db.judgements.add(
      judgement({ id: "j2", status: "running", aiVerdict: undefined }),
    );
    await applyJudgement("j2", db);
    expect(await db.logs.count()).toBe(0);
    expect((await db.judgements.get("j2"))?.appliedVerdict).toBeUndefined();
  });

  it("利用者の判定が AI の判定より優先され、AI の判定は残る", async () => {
    await db.judgements.add(judgement({ aiVerdict: "not_clear" }));
    await applyJudgement("j1", db);
    expect(await db.logs.count()).toBe(0);
    await setUserVerdict("j1", "clear", db);
    expect(await logOf()).toMatchObject({ done: true, judgementId: "j1" });
    expect((await db.judgements.get("j1"))?.aiVerdict).toBe("not_clear");
  });
});

describe("人が手を加えた記録 (8.4)", () => {
  it("recordDone と recordMissed が既存の記録を更新する時は judgementId を消す", async () => {
    await db.judgements.add(judgement());
    await applyJudgement("j1", db);
    await recordDone("h1", today(), 2, db);
    expect((await logOf())?.judgementId).toBeUndefined();

    await db.logs.clear();
    await db.judgements.update("j1", { appliedVerdict: undefined });
    await applyJudgement("j1", db);
    await recordMissed("h1", today(), [], undefined, db);
    expect((await logOf())?.judgementId).toBeUndefined();
  });
});

describe("確認中の判定と「何があった?」(8.4)", () => {
  it("確認中の習慣について、「何があった?」と聞かない", async () => {
    const yesterday = addDays(today(), -1);
    const twoDaysAgo = addDays(today(), -2);
    await db.judgements.add(
      judgement({
        id: "j1",
        date: yesterday,
        status: "running",
        aiVerdict: undefined,
      }),
    );
    await db.judgements.add(
      judgement({
        id: "j2",
        date: twoDaysAgo,
        status: "error",
        aiVerdict: undefined,
      }),
    );
    const pending = pendingJudgementKeys(await db.judgements.toArray());
    const prompts = pendingReasonPrompts([habit], [], today(), pending);
    expect(prompts.map((p) => p.date)).not.toContain(yesterday);
    expect(prompts.map((p) => p.date)).toContain(twoDaysAgo);
  });

  it.each(["sending", "queued", "running"] as const)(
    "%s は確認中として扱う",
    (status) => {
      const keys = pendingJudgementKeys([judgement({ status })]);
      expect(keys.has(`h1:${today()}`)).toBe(true);
    },
  );
});
