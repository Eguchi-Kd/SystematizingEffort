import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { AppDatabase } from "../../db/db";
import { addDays, toLocalDate } from "../../domain/dates";
import type { Habit, JudgeConfig } from "../../domain/types";
import { currentApiBase, fetchHealth, findBridge, resetApiBaseForTest, type FetchFn } from "../api";
import {
  canResend,
  clearUnsentForTest,
  resend,
  submit,
  syncPending,
} from "../sync";

let db: AppDatabase;

const config: JudgeConfig = {
  enabled: true,
  evidence: "text",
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
  amount: 2,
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

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });

/** 呼ばれた URL と本文を記録し、順に応答を返す偽の fetch */
function fakeFetch(
  handler: (url: string, init?: RequestInit) => Response | Promise<Response>,
) {
  const calls: { url: string; init?: RequestInit }[] = [];
  const fn: FetchFn = async (input, init) => {
    const url =
      typeof input === "string"
        ? input
        : input instanceof URL
          ? input.href
          : input.url;
    calls.push({ url, init });
    return handler(url, init);
  };
  return { fn, calls };
}

const unreachable: FetchFn = async () => {
  throw new TypeError("Failed to fetch");
};

beforeEach(async () => {
  db = new AppDatabase(`test-${crypto.randomUUID()}`);
  await db.habits.add(habit);
  clearUnsentForTest();
  resetApiBaseForTest();
});
afterEach(async () => {
  await db.delete();
});

describe("fetchHealth (8.5)", () => {
  it("bridge の形の JSON なら使える", async () => {
    const f = fakeFetch(() =>
      json(200, {
        service: "effort-system-bridge",
        ollama: "ok",
        model: "m",
        modelAvailable: true,
      }),
    );
    expect(await fetchHealth(f.fn)).toMatchObject({ ollama: "ok" });
    expect(f.calls[0]?.url).toBe("/api/health");
  });

  it("公開版(HTML が返る)では使えない", async () => {
    const f = fakeFetch(
      () => new Response("<!doctype html><title>404</title>", { status: 404 }),
    );
    expect(await fetchHealth(f.fn)).toBeUndefined();
    const ok = fakeFetch(
      () => new Response("<!doctype html>", { status: 200 }),
    );
    expect(await fetchHealth(ok.fn)).toBeUndefined();
  });

  it("形の違う JSON やつながらない時は使えない", async () => {
    expect(
      await fetchHealth(fakeFetch(() => json(200, { ok: true })).fn),
    ).toBeUndefined();
    expect(await fetchHealth(unreachable)).toBeUndefined();
  });
});

describe("findBridge (GitHub Pages から PC の bridge を使う)", () => {
  const healthBody = {
    service: "effort-system-bridge",
    ollama: "ok",
    model: "m",
    modelAvailable: true,
  };
  const REMOTE = "https://my-pc.tail1234.ts.net";

  it("画面と同じ場所に bridge があれば、そちらを使う(設定したアドレスは見ない)", async () => {
    const f = fakeFetch(() => json(200, healthBody));
    expect(await findBridge(f.fn, REMOTE)).toMatchObject({ ollama: "ok" });
    expect(f.calls.map((c) => c.url)).toEqual(["/api/health"]);
    expect(currentApiBase()).toBe("/api");
  });

  it("同じ場所になければ、設定したアドレスの bridge を使い、以後の送り先もそこにする", async () => {
    const f = fakeFetch((url) =>
      url.startsWith(REMOTE)
        ? json(200, healthBody)
        : new Response("<!doctype html>", { status: 404 }),
    );
    expect(await findBridge(f.fn, REMOTE)).toMatchObject({ ollama: "ok" });
    expect(f.calls.map((c) => c.url)).toEqual(["/api/health", `${REMOTE}/api/health`]);
    expect(currentApiBase()).toBe(`${REMOTE}/api`);

    const post = fakeFetch(() => json(202, { id: "x", status: "queued" }));
    await submit(habit, { kind: "text", text: "片付けた" }, { db, fetchFn: post.fn });
    expect(post.calls[0]?.url).toBe(`${REMOTE}/api/judgements`);
  });

  it("同じ場所が bridge でない(HTML が返る)と分かったら、次からは同じ場所を確かめない", async () => {
    const f = fakeFetch((url) =>
      url.startsWith(REMOTE)
        ? json(200, healthBody)
        : new Response("<!doctype html>", { status: 404 }),
    );
    await findBridge(f.fn, REMOTE);
    await findBridge(f.fn, REMOTE);
    expect(f.calls.map((c) => c.url)).toEqual([
      "/api/health",
      `${REMOTE}/api/health`,
      `${REMOTE}/api/health`,
    ]);
  });

  it("同じ場所につながらなかっただけなら、次もまた同じ場所を確かめる(PCが後から動き出した時のため)", async () => {
    let calls = 0;
    const f = fakeFetch(() => {
      calls++;
      if (calls === 1) throw new TypeError("Failed to fetch");
      return json(200, healthBody);
    });
    expect(await findBridge(f.fn, undefined)).toBeUndefined();
    expect(await findBridge(f.fn, undefined)).toMatchObject({ ollama: "ok" });
    expect(f.calls.map((c) => c.url)).toEqual(["/api/health", "/api/health"]);
  });

  it("どちらにもなければ undefined。アドレスを設定していなければ、同じ場所だけを確かめる", async () => {
    const html = fakeFetch(() => new Response("<!doctype html>", { status: 404 }));
    expect(await findBridge(html.fn, undefined)).toBeUndefined();
    expect(html.calls.map((c) => c.url)).toEqual(["/api/health"]);
    expect(await findBridge(unreachable, REMOTE)).toBeUndefined();
  });
});

describe("submit (8.2)", () => {
  it("提出の記録を作り、受け付けられたら queued にする。日付と設定は提出時のもの", async () => {
    const f = fakeFetch(() => json(202, { id: "x", status: "queued" }));
    const now = new Date("2026-12-20T23:59:00");
    const j = await submit(
      habit,
      { kind: "text", text: "片付けた" },
      { db, fetchFn: f.fn, now: () => now },
    );
    const saved = await db.judgements.get(j.id);
    expect(saved).toMatchObject({
      habitId: "h1",
      date: "2026-12-20",
      status: "queued",
      configSnapshot: config,
      amountSnapshot: 2,
    });
    const body = f.calls[0]?.init?.body;
    expect(body).toBeInstanceOf(FormData);
    const meta = JSON.parse(String((body as FormData).get("meta")));
    expect(meta).toEqual({ id: j.id, config, text: "片付けた" });
  });

  it("写真は image として送る", async () => {
    const f = fakeFetch(() => json(202, { id: "x", status: "queued" }));
    const image = new Blob([new Uint8Array([0xff, 0xd8, 0xff])], {
      type: "image/jpeg",
    });
    await submit(
      { ...habit, judge: { ...config, evidence: "photo" } },
      { kind: "photo", image },
      { db, fetchFn: f.fn },
    );
    const body = f.calls[0]?.init?.body as FormData;
    expect(body.get("image")).toBeInstanceOf(Blob);
    expect(JSON.parse(String(body.get("meta")))).not.toHaveProperty("text");
  });

  it("送信に失敗したら sending のまま残し、同じ id で再送できる", async () => {
    const j = await submit(
      habit,
      { kind: "text", text: "片付けた" },
      { db, fetchFn: unreachable },
    );
    expect(await db.judgements.get(j.id)).toMatchObject({
      status: "sending",
      errorCode: "send_failed",
    });
    expect(canResend(j.id)).toBe(true);

    const f = fakeFetch(() => json(202, { id: j.id, status: "queued" }));
    expect(await resend(j.id, { db, fetchFn: f.fn })).toBe(true);
    expect(
      JSON.parse(String((f.calls[0]?.init?.body as FormData).get("meta"))).id,
    ).toBe(j.id);
    expect(await db.judgements.get(j.id)).toMatchObject({ status: "queued" });
    expect(canResend(j.id)).toBe(false);
  });

  it("送れなかった写真は、習慣ごとに最新の1枚だけメモリに残す。古い方は再提出を促す", async () => {
    const photoHabit = { ...habit, judge: { ...config, evidence: "photo" as const } };
    const image = () => new Blob([new Uint8Array([0xff, 0xd8, 0xff])], { type: "image/jpeg" });
    const first = await submit(photoHabit, { kind: "photo", image: image() }, { db, fetchFn: unreachable });
    expect(canResend(first.id)).toBe(true);

    const second = await submit(photoHabit, { kind: "photo", image: image() }, { db, fetchFn: unreachable });
    expect(canResend(second.id)).toBe(true);
    expect(canResend(first.id)).toBe(false);
    // 古い方は再送できないので、確認中のまま残さず、もう一度の提出を促す
    expect(await db.judgements.get(first.id)).toMatchObject({ status: "error", errorCode: "upload_lost" });
    expect(await db.judgements.get(second.id)).toMatchObject({ status: "sending", errorCode: "send_failed" });
  });

  it("文章も、送れなかったものは習慣ごとに最新の1つだけ残す", async () => {
    const first = await submit(habit, { kind: "text", text: "1回目" }, { db, fetchFn: unreachable });
    const second = await submit(habit, { kind: "text", text: "2回目" }, { db, fetchFn: unreachable });
    expect(canResend(first.id)).toBe(false);
    expect(canResend(second.id)).toBe(true);
    expect(await db.judgements.get(first.id)).toMatchObject({ status: "error", errorCode: "upload_lost" });
  });

  it("写真と文章は区別せず、同じ習慣なら新しい方だけ残す", async () => {
    const image = new Blob([new Uint8Array([0xff, 0xd8, 0xff])], { type: "image/jpeg" });
    const photo = await submit({ ...habit, judge: { ...config, evidence: "photo" } }, { kind: "photo", image }, { db, fetchFn: unreachable });
    const text = await submit(habit, { kind: "text", text: "片付けた" }, { db, fetchFn: unreachable });
    expect([canResend(photo.id), canResend(text.id)]).toEqual([false, true]);
  });

  it.each<["photo" | "text"]>([["photo"], ["text"]])(
    "新しい提出が PC に届いたら、同じ習慣の前に送れなかったもの(%s)も手放す",
    async (kind) => {
      const evidence = () =>
        kind === "photo"
          ? { kind: "photo" as const, image: new Blob([new Uint8Array([0xff, 0xd8, 0xff])], { type: "image/jpeg" }) }
          : { kind: "text" as const, text: "片付けた" };
      const h = { ...habit, judge: { ...config, evidence: kind } };
      const old = await submit(h, evidence(), { db, fetchFn: unreachable });
      const f = fakeFetch(() => json(202, { id: "x", status: "queued" }));
      const fresh = await submit(h, evidence(), { db, fetchFn: f.fn });
      expect(canResend(old.id)).toBe(false);
      expect(await db.judgements.get(old.id)).toMatchObject({ status: "error", errorCode: "upload_lost" });
      expect(await db.judgements.get(fresh.id)).toMatchObject({ status: "queued" });
    },
  );

  it("PC に断られた提出では、前に送れなかったものを手放さない(送り直せる方を残す)", async () => {
    const old = await submit(habit, { kind: "text", text: "片付けた" }, { db, fetchFn: unreachable });
    const f = fakeFetch(() => json(400, { error: "invalid_input" }));
    await submit(habit, { kind: "text", text: "x" }, { db, fetchFn: f.fn });
    expect(canResend(old.id)).toBe(true);
  });

  it("別の習慣の送れなかったものは消さない", async () => {
    await db.habits.add({ ...habit, id: "h2" });
    const other = await submit({ ...habit, id: "h2" }, { kind: "text", text: "a" }, { db, fetchFn: unreachable });
    const mine = await submit(habit, { kind: "text", text: "b" }, { db, fetchFn: unreachable });
    const f = fakeFetch(() => json(202, { id: "x", status: "queued" }));
    await submit(habit, { kind: "text", text: "c" }, { db, fetchFn: f.fn });
    expect([canResend(other.id), canResend(mine.id)]).toEqual([true, false]);
  });

  it("bridge が断ったら error と code を残す", async () => {
    const f = fakeFetch(() => json(400, { error: "image_unreadable" }));
    const j = await submit(
      habit,
      { kind: "text", text: "x" },
      { db, fetchFn: f.fn },
    );
    expect(await db.judgements.get(j.id)).toMatchObject({
      status: "error",
      errorCode: "image_unreadable",
    });
  });
});

describe("syncPending (8.5)", () => {
  async function queued(date = toLocalDate(new Date())) {
    const f = fakeFetch(() => json(202, { id: "x", status: "queued" }));
    const j = await submit(
      habit,
      { kind: "text", text: "片付けた" },
      { db, fetchFn: f.fn },
    );
    await db.judgements.update(j.id, { date });
    return j.id;
  }

  it("done が届いたら結果と票の内訳を保存し、記録に反映する", async () => {
    const id = await queued();
    const f = fakeFetch(() =>
      json(200, {
        id,
        status: "done",
        result: {
          verdict: "clear",
          reason: "床に物がない",
          reflection: "一言",
          votes: [
            { verdict: "clear" },
            { verdict: "invalid" },
            { verdict: "clear" },
          ],
          elapsedMs: 1,
        },
      }),
    );
    expect(
      await syncPending({ includeSending: false }, { db, fetchFn: f.fn }),
    ).toBe("ok");
    expect(await db.judgements.get(id)).toMatchObject({
      status: "done",
      aiVerdict: "clear",
      reason: "床に物がない",
      reflection: "一言",
      votes: { clear: 2, notClear: 0, unsure: 0, invalid: 1 },
      appliedVerdict: "clear",
    });
    const logs = await db.logs.toArray();
    expect(logs).toEqual([
      expect.objectContaining({ done: true, amount: 2, judgementId: id }),
    ]);
  });

  it("5日前に提出した判定の結果が今日届いても、提出した日に反映される", async () => {
    const date = addDays(toLocalDate(new Date()), -5);
    const id = await queued(date);
    const f = fakeFetch(() =>
      json(200, {
        id,
        status: "done",
        result: { verdict: "clear", reason: "r", reflection: "", votes: [] },
      }),
    );
    await syncPending({ includeSending: false }, { db, fetchFn: f.fn });
    expect((await db.logs.toArray())[0]?.date).toBe(date);
  });

  it("PCにつながらない時は状態を消さず unreachable を返す", async () => {
    const id = await queued();
    expect(
      await syncPending(
        { includeSending: false },
        { db, fetchFn: unreachable },
      ),
    ).toBe("unreachable");
    expect((await db.judgements.get(id))?.status).toBe("queued");
  });

  it("公開版のように HTML の 404 が返ったら、つながらない扱いにして状態を消さない", async () => {
    const id = await queued();
    const f = fakeFetch(() => new Response("<!doctype html>", { status: 404 }));
    expect(
      await syncPending({ includeSending: false }, { db, fetchFn: f.fn }),
    ).toBe("unreachable");
    expect((await db.judgements.get(id))?.status).toBe("queued");
  });

  it("結果を保存した後、PCに受け取ったことを伝えて(DELETE)、PCの結果を消してもらう", async () => {
    const id = await queued();
    const f = fakeFetch((_url, init) =>
      init?.method === "DELETE"
        ? new Response(null, { status: 204 })
        : json(200, {
            id,
            status: "done",
            result: { verdict: "clear", reason: "r", reflection: "", votes: [{ verdict: "clear" }], elapsedMs: 1 },
          }),
    );
    await syncPending({ includeSending: false }, { db, fetchFn: f.fn });
    const deletes = f.calls.filter((c) => c.init?.method === "DELETE");
    expect(deletes).toHaveLength(1);
    expect(deletes[0]!.url).toContain(`/judgements/${id}`);
    expect((await db.judgements.get(id))?.status).toBe("done");
  });

  it("失敗で終わった結果も、受け取ったら消してもらう", async () => {
    const id = await queued();
    const f = fakeFetch((_url, init) =>
      init?.method === "DELETE"
        ? new Response(null, { status: 204 })
        : json(200, { id, status: "error", errorCode: "timeout" }),
    );
    await syncPending({ includeSending: false }, { db, fetchFn: f.fn });
    expect(f.calls.filter((c) => c.init?.method === "DELETE")).toHaveLength(1);
  });

  it("まだ終わっていなければ消してもらわない", async () => {
    const id = await queued();
    const f = fakeFetch(() => json(200, { id, status: "running" }));
    await syncPending({ includeSending: false }, { db, fetchFn: f.fn });
    expect(f.calls.filter((c) => c.init?.method === "DELETE")).toHaveLength(0);
  });

  it("消してもらうのに失敗しても、受け取った結果はそのまま残る(PCの分は30日で消える)", async () => {
    const id = await queued();
    const f = fakeFetch((_url, init) => {
      if (init?.method === "DELETE") throw new TypeError("Failed to fetch");
      return json(200, {
        id,
        status: "done",
        result: { verdict: "clear", reason: "r", reflection: "", votes: [{ verdict: "clear" }], elapsedMs: 1 },
      });
    });
    expect(await syncPending({ includeSending: false }, { db, fetchFn: f.fn })).toBe("ok");
    expect(await db.judgements.get(id)).toMatchObject({ status: "done", appliedVerdict: "clear" });
  });

  it("error が届いたら code を残す", async () => {
    const id = await queued();
    const f = fakeFetch(() =>
      json(200, { id, status: "error", errorCode: "ollama_unreachable" }),
    );
    await syncPending({ includeSending: false }, { db, fetchFn: f.fn });
    expect(await db.judgements.get(id)).toMatchObject({
      status: "error",
      errorCode: "ollama_unreachable",
    });
  });

  it("開いた時に sending のまま残っていて bridge に同じ id がなければ upload_lost", async () => {
    const j = await submit(
      habit,
      { kind: "text", text: "x" },
      { db, fetchFn: unreachable },
    );
    clearUnsentForTest(); // 画面を閉じて開き直した状態
    const f = fakeFetch(() => json(404, { error: "not_found" }));
    await syncPending({ includeSending: false }, { db, fetchFn: f.fn });
    expect((await db.judgements.get(j.id))?.status).toBe("sending"); // 定期の確認では触らない
    await syncPending({ includeSending: true }, { db, fetchFn: f.fn });
    expect(await db.judgements.get(j.id)).toMatchObject({
      status: "error",
      errorCode: "upload_lost",
    });
  });

  it("開いた時に sending でも、bridge が受け付けていれば状態を取り込む", async () => {
    const j = await submit(
      habit,
      { kind: "text", text: "x" },
      { db, fetchFn: unreachable },
    );
    clearUnsentForTest();
    const f = fakeFetch(() => json(200, { id: j.id, status: "running" }));
    await syncPending({ includeSending: true }, { db, fetchFn: f.fn });
    expect((await db.judgements.get(j.id))?.status).toBe("running");
  });

  it("AI審判の記録を手で取り消した後、再び状態を取得しても復活しない", async () => {
    const id = await queued();
    const done = () =>
      json(200, {
        id,
        status: "done",
        result: { verdict: "clear", reason: "r", reflection: "", votes: [] },
      });
    await syncPending(
      { includeSending: false },
      { db, fetchFn: fakeFetch(done).fn },
    );
    await db.logs.clear();
    // 何らかの理由で状態が戻り、もう一度取得した場合
    await db.judgements.update(id, { status: "running" });
    await syncPending(
      { includeSending: false },
      { db, fetchFn: fakeFetch(done).fn },
    );
    expect(await db.logs.count()).toBe(0);
  });
});
