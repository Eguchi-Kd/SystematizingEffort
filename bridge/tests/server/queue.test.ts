import { readdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { JudgeError } from "../../src/judge/types.js";
import { JobQueue } from "../../src/server/queue.js";
import { type Job, JobStore } from "../../src/server/store.js";
import { JPEG, output, recordingJudge, tempDir, uuid, waitFor } from "./helpers.js";

let dir: string;
let cleanup: () => Promise<void>;
let store: JobStore;
beforeEach(async () => {
  ({ dir, cleanup } = await tempDir());
  store = new JobStore(dir);
  await store.init();
});
afterEach(async () => cleanup());

const NOW = new Date("2026-12-26T00:00:00.000Z");

function job(n: number, patch: Partial<Job> = {}): Job {
  return {
    id: uuid(n),
    status: "queued",
    createdAt: new Date(NOW.getTime() + n).toISOString(),
    updatedAt: NOW.toISOString(),
    attempts: 0,
    input: {
      evidence: "text",
      text: "床の物を棚に戻した",
      criterion: "床に物が落ちていない",
      selfImage: "自分像",
      temperature: 0.7,
      votes: 3,
    },
    ...patch,
  };
}

function photoJob(n: number, patch: Partial<Job> = {}): Job {
  const base = job(n, patch);
  return {
    ...base,
    input: { ...base.input!, evidence: "photo", imageType: "image/jpeg", text: undefined },
  };
}

describe("JobQueue (6.3)", () => {
  it("1件が失敗しても次が動き、状態ファイルに入力を残さない", async () => {
    const r = recordingJudge(async (_input, call) => {
      if (call === 1) throw new TypeError("壊れた");
      return output("not_clear");
    });
    const q = new JobQueue({ store, judge: r.judge });
    await store.save(job(1));
    await store.save(job(2));
    q.enqueue(uuid(1));
    q.enqueue(uuid(2));
    await q.whenIdle();
    const j1 = await store.get(uuid(1));
    const j2 = await store.get(uuid(2));
    expect(j1).toMatchObject({ status: "error", errorCode: "internal", attempts: 1 });
    expect(j2).toMatchObject({ status: "done", attempts: 1, result: { verdict: "not_clear" } });
    expect(j1?.input).toBeUndefined();
    expect(j2?.input).toBeUndefined();
    expect(j2?.finishedAt).toBeDefined();
  });

  it("JudgeError の code をそのまま記録する", async () => {
    const r = recordingJudge(async () => {
      throw new JudgeError("ollama_unreachable", "x");
    });
    const q = new JobQueue({ store, judge: r.judge });
    await store.save(job(1));
    q.enqueue(uuid(1));
    await q.whenIdle();
    expect(await store.get(uuid(1))).toMatchObject({ status: "error", errorCode: "ollama_unreachable" });
  });

  it("写真は成功しても失敗しても削除する", async () => {
    const r = recordingJudge(async (_i, call) => {
      if (call === 2) throw new JudgeError("timeout", "x");
      return output();
    });
    const q = new JobQueue({ store, judge: r.judge });
    for (const n of [1, 2]) {
      await store.save(photoJob(n));
      await store.saveImage(uuid(n), "image/jpeg", JPEG());
    }
    expect(await store.listImageFiles()).toHaveLength(2);
    q.enqueue(uuid(1));
    q.enqueue(uuid(2));
    await q.whenIdle();
    expect(r.calls.map((c) => c.evidence.kind)).toEqual(["photo", "photo"]);
    expect((await store.get(uuid(1)))?.status).toBe("done");
    expect((await store.get(uuid(2)))?.status).toBe("error");
    expect(await store.listImageFiles()).toEqual([]);
  });

  it("写真のファイルが読めなければ失敗にし、次へ進む", async () => {
    const r = recordingJudge();
    const q = new JobQueue({ store, judge: r.judge });
    await store.save(photoJob(1)); // 写真を保存しない
    await store.save(job(2));
    q.enqueue(uuid(1));
    q.enqueue(uuid(2));
    await q.whenIdle();
    expect((await store.get(uuid(1)))?.status).toBe("error");
    expect((await store.get(uuid(2)))?.status).toBe("done");
  });

  it("同時に3件入れても1件ずつ、入れた順に処理する", async () => {
    const r = recordingJudge(async () => {
      await new Promise((res) => setTimeout(res, 20));
      return output();
    });
    const q = new JobQueue({ store, judge: r.judge });
    for (const n of [1, 2, 3]) {
      await store.save(job(n, { input: { ...job(n).input!, text: `証拠${n}` } }));
      q.enqueue(uuid(n));
    }
    await q.whenIdle();
    expect(r.maxActive).toBe(1);
    expect(r.calls.map((c) => (c.evidence.kind === "text" ? c.evidence.text : ""))).toEqual(["証拠1", "証拠2", "証拠3"]);
  });

  it("同じ仕事を2回入れても1回だけ処理する", async () => {
    const r = recordingJudge();
    const q = new JobQueue({ store, judge: r.judge });
    await store.save(job(1));
    q.enqueue(uuid(1));
    q.enqueue(uuid(1));
    await q.whenIdle();
    expect(r.calls).toHaveLength(1);
  });
});

describe("JobQueue.recover(起動時)", () => {
  it("running のまま残った仕事は1回だけやり直す", async () => {
    await store.save(photoJob(1, { status: "running", attempts: 1 }));
    await store.saveImage(uuid(1), "image/jpeg", JPEG());
    const r = recordingJudge();
    const q = new JobQueue({ store, judge: r.judge, now: () => NOW });
    await q.recover();
    await q.whenIdle();
    expect(r.calls).toHaveLength(1);
    expect(await store.get(uuid(1))).toMatchObject({ status: "done", attempts: 2 });
    expect(await store.listImageFiles()).toEqual([]);
  });

  it("2回目も中断されていたら error(interrupted)にし、写真を消す", async () => {
    await store.save(photoJob(1, { status: "running", attempts: 2 }));
    await store.saveImage(uuid(1), "image/jpeg", JPEG());
    const r = recordingJudge();
    const q = new JobQueue({ store, judge: r.judge, now: () => NOW });
    await q.recover();
    await q.whenIdle();
    expect(r.calls).toHaveLength(0);
    const j = await store.get(uuid(1));
    expect(j).toMatchObject({ status: "error", errorCode: "interrupted" });
    expect(j?.input).toBeUndefined();
    expect(await store.listImageFiles()).toEqual([]);
  });

  it("queued の仕事は受け付けた順に処理する", async () => {
    await store.save(job(2, { input: { ...job(2).input!, text: "二" } }));
    await store.save(job(1, { input: { ...job(1).input!, text: "一" } }));
    const r = recordingJudge();
    const q = new JobQueue({ store, judge: r.judge, now: () => NOW });
    await q.recover();
    await q.whenIdle();
    expect(r.calls.map((c) => (c.evidence.kind === "text" ? c.evidence.text : ""))).toEqual(["一", "二"]);
  });

  it("対応する仕事のない写真、終わった仕事の写真、一時ファイルを消す", async () => {
    await store.save(photoJob(1)); // 待ち中:写真を残す
    await store.saveImage(uuid(1), "image/jpeg", JPEG());
    await store.saveImage(uuid(2), "image/jpeg", JPEG()); // 仕事なし
    await store.save(job(3, { status: "done", input: undefined, finishedAt: NOW.toISOString() }));
    await store.saveImage(uuid(3), "image/png", JPEG()); // 終わった仕事
    await writeFile(path.join(store.imagesDir, `${uuid(4)}.jpg.abc.tmp`), "x"); // 書きかけ
    await writeFile(path.join(store.imagesDir, "secret.jpg"), "x"); // 形の違う名前
    const gate = recordingJudge(() => new Promise(() => {})); // 判定は終わらせない
    const errors: string[] = [];
    const q = new JobQueue({ store, judge: gate.judge, now: () => NOW, logger: { info: () => {}, error: (m) => errors.push(m) } });
    await q.recover();
    // 待ち中の仕事1が判定に入るまで待つ(入る前に失敗すると写真が消えるので、ログも一緒に確かめる)
    await waitFor(() => gate.calls.length === 1 || errors.length > 0);
    expect({ files: await store.listImageFiles(), errors }).toEqual({ files: [`${uuid(1)}.jpg`], errors: [] });
  });

  it("完了から30日を過ぎた記録を消し、それより新しい記録は残す", async () => {
    const day = 24 * 60 * 60 * 1000;
    const at = (d: number) => new Date(NOW.getTime() - d * day).toISOString();
    await store.save(job(1, { status: "done", input: undefined, finishedAt: at(31) }));
    await store.save(job(2, { status: "error", input: undefined, finishedAt: at(30.5) }));
    await store.save(job(3, { status: "done", input: undefined, finishedAt: at(29) }));
    const q = new JobQueue({ store, judge: recordingJudge().judge, now: () => NOW });
    await q.recover();
    expect((await store.list()).map((j) => j.id).sort()).toEqual([uuid(3)]);
  });
});

describe("JobStore", () => {
  it("書き込みの後に一時ファイルを残さない", async () => {
    await store.save(job(1));
    await store.saveImage(uuid(1), "image/jpeg", JPEG());
    expect(await readdir(store.jobsDir)).toEqual([`${uuid(1)}.json`]);
    expect(await readdir(store.imagesDir)).toEqual([`${uuid(1)}.jpg`]);
  });

  it("UUID でない id ではファイルを作らない", async () => {
    await expect(store.save(job(1, { id: "../evil" }))).rejects.toThrow();
    await expect(store.saveImage("../evil", "image/jpeg", JPEG())).rejects.toThrow();
  });

  it("壊れた状態ファイルは list で飛ばす", async () => {
    await store.save(job(1));
    await writeFile(path.join(store.jobsDir, `${uuid(2)}.json`), "{ broken");
    expect((await store.list()).map((j) => j.id)).toEqual([uuid(1)]);
  });
});
