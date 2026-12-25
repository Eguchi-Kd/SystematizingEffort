import { describe, expect, it } from "vitest";
import { runJudge } from "../../src/judge/runJudge.js";
import { type ChatRequest, JudgeError, type OllamaClient } from "../../src/judge/types.js";

type Step = { verdict: "clear" | "not_clear" | "unsure" | "invalid"; reason?: string; observation?: string } | Error;

function voteBody(step: Exclude<Step, Error>) {
  const content =
    step.verdict === "invalid"
      ? "クリアです"
      : JSON.stringify({
          observation: step.observation ?? `観察(${step.verdict})`,
          verdict: step.verdict,
          reason: step.reason ?? `理由(${step.verdict})`,
        });
  return { message: { role: "assistant", content }, done: true, done_reason: "stop" };
}

/**
 * 判定の応答を順に返し、一言のリクエストには reflection を返す偽の client。
 * reflection に配列を渡すと、呼ばれるたびに順に返す(最後の要素を使い続ける)
 */
function fakeClient(steps: Step[], reflection: unknown | Error | (unknown | Error)[] = '{"reflection":"一言。"}') {
  const judgeCalls: ChatRequest[] = [];
  const reflectionCalls: ChatRequest[] = [];
  const client: OllamaClient = {
    async chat(request) {
      if ("reflection" in (request.format.properties as Record<string, unknown>)) {
        reflectionCalls.push(request);
        const list = Array.isArray(reflection) ? reflection : [reflection];
        const r = list[Math.min(reflectionCalls.length, list.length) - 1];
        if (r instanceof Error) throw r;
        return { message: { content: r }, done: true, done_reason: "stop" };
      }
      judgeCalls.push(request);
      const step = steps[judgeCalls.length - 1];
      if (!step) throw new Error("予定より多く呼ばれた");
      if (step instanceof Error) throw step;
      return voteBody(step);
    },
  };
  return { client, judgeCalls, reflectionCalls };
}

const textInput = (votes: 1 | 3 | 5 = 3) => ({
  evidence: { kind: "text" as const, text: "床の物を棚に戻した" },
  criterion: "床に物が落ちていない",
  selfImage: "部屋をすぐ使える状態に保てる人",
  temperature: 0.7,
  votes,
});
const opts = { model: "qwen3.5:9b" };

async function codeOf(p: Promise<unknown>): Promise<string | undefined> {
  try {
    await p;
  } catch (e) {
    return e instanceof JudgeError ? e.code : "not-judge-error";
  }
  return undefined;
}

describe("runJudge (5.4, 7.3)", () => {
  it("C C で判定を2回だけ呼ぶ", async () => {
    const f = fakeClient([{ verdict: "clear" }, { verdict: "clear" }, { verdict: "not_clear" }]);
    const out = await runJudge(textInput(), f.client, opts);
    expect(f.judgeCalls).toHaveLength(2);
    expect(out.verdict).toBe("clear");
    expect(out.votes.map((v) => v.verdict)).toEqual(["clear", "clear"]);
  });

  it("C N C で3回呼ぶ。seed は 1, 2, 3", async () => {
    const f = fakeClient([{ verdict: "clear" }, { verdict: "not_clear" }, { verdict: "clear" }]);
    const out = await runJudge(textInput(), f.client, opts);
    expect(f.judgeCalls).toHaveLength(3);
    expect(f.judgeCalls.map((r) => r.options.seed)).toEqual([1, 2, 3]);
    expect(out.verdict).toBe("clear");
  });

  it("2票目で接続失敗なら全体が失敗", async () => {
    const f = fakeClient([{ verdict: "clear" }, new JudgeError("ollama_unreachable", "x"), { verdict: "clear" }]);
    expect(await codeOf(runJudge(textInput(), f.client, opts))).toBe("ollama_unreachable");
    expect(f.judgeCalls).toHaveLength(2);
    expect(f.reflectionCalls).toHaveLength(0);
  });

  it("自分像への一言が失敗しても判定は成功", async () => {
    const f = fakeClient([{ verdict: "clear" }, { verdict: "clear" }], new JudgeError("timeout", "x"));
    const out = await runJudge(textInput(), f.client, opts);
    expect(out.verdict).toBe("clear");
    expect(out.reflection).toBe("");
    expect(f.reflectionCalls).toHaveLength(1);
  });

  it("全票 invalid なら model_output_invalid", async () => {
    const f = fakeClient([{ verdict: "invalid" }, { verdict: "invalid" }, { verdict: "invalid" }]);
    expect(await codeOf(runJudge(textInput(), f.client, opts))).toBe("model_output_invalid");
    expect(f.reflectionCalls).toHaveLength(0);
  });

  // ---- 7.3 にない追加(cpp-judge のテストから) ----

  it("HTTP 200 以外なら全体が失敗", async () => {
    const f = fakeClient([new JudgeError("ollama_http_error", "x")]);
    expect(await codeOf(runJudge(textInput(), f.client, opts))).toBe("ollama_http_error");
  });

  it("undecided なら理由は固定で、一言は呼ばない", async () => {
    const f = fakeClient([{ verdict: "clear" }, { verdict: "not_clear" }, { verdict: "unsure" }]);
    const out = await runJudge(textInput(), f.client, opts);
    expect(out.verdict).toBe("undecided");
    expect(out.reason).toBe("判定が分かれたか、証拠から確認できませんでした");
    expect(out.reflection).toBe("");
    expect(f.reflectionCalls).toHaveLength(0);
  });

  it("最終結果と同じ最初の票から理由と観察を採用し、一言に渡す", async () => {
    const f = fakeClient([
      { verdict: "not_clear", reason: "N1", observation: "obsN1" },
      { verdict: "clear", reason: "C1", observation: "obsC1" },
      { verdict: "clear", reason: "C2", observation: "obsC2" },
    ]);
    const out = await runJudge(textInput(), f.client, opts);
    expect(out.verdict).toBe("clear");
    expect(out.reason).toBe("C1");
    expect(out.reflection).toBe("一言。");
    const user = f.reflectionCalls[0]?.messages[1]?.content ?? "";
    expect(user).toContain("obsC1");
    expect(user).toContain("部屋をすぐ使える状態に保てる人");
    expect(user).not.toContain("obsC2");
  });

  // ---- 追加 ----

  // ---- 一言の文字数の確認と送り直し(利用者の判断。4.4 と異なる) ----

  const refl = (text: string) => JSON.stringify({ reflection: text });

  it("一言は60文字ちょうどなら1回で採用する", async () => {
    const f = fakeClient([{ verdict: "clear" }, { verdict: "clear" }], refl("あ".repeat(60)));
    const out = await runJudge(textInput(), f.client, opts);
    expect(out.reflection).toBe("あ".repeat(60));
    expect(f.reflectionCalls).toHaveLength(1);
  });

  it("一言が61文字なら送り直し、60文字以内が取れた時点でやめる", async () => {
    const f = fakeClient([{ verdict: "clear" }, { verdict: "clear" }], [refl("あ".repeat(61)), refl("短い一言。"), refl("呼ばれない")]);
    const out = await runJudge(textInput(), f.client, opts);
    expect(out.reflection).toBe("短い一言。");
    expect(f.reflectionCalls).toHaveLength(2);
  });

  it("一言が空なら送り直す", async () => {
    const f = fakeClient([{ verdict: "clear" }, { verdict: "clear" }], ['{"reflection":""}', "読めない", refl("一言。")]);
    const out = await runJudge(textInput(), f.client, opts);
    expect(out.reflection).toBe("一言。");
    expect(f.reflectionCalls).toHaveLength(3);
  });

  it("3回とも空か長すぎれば、空のまま判定は成功(4回目は送らない)", async () => {
    const f = fakeClient([{ verdict: "clear" }, { verdict: "clear" }], ['{"reflection":""}', refl("い".repeat(61)), refl("う".repeat(80)), refl("呼ばれない")]);
    const out = await runJudge(textInput(), f.client, opts);
    expect(out.verdict).toBe("clear");
    expect(out.reflection).toBe("");
    expect(f.reflectionCalls).toHaveLength(3);
  });

  it("文字数は前後の空白を除き、絵文字も1文字と数える", async () => {
    const f = fakeClient([{ verdict: "clear" }, { verdict: "clear" }], refl("  " + "😀".repeat(60) + " "));
    const out = await runJudge(textInput(), f.client, opts);
    expect(out.reflection).toBe("😀".repeat(60));
    expect(f.reflectionCalls).toHaveLength(1);
  });

  it("一言の通信が失敗したら送り直さない", async () => {
    const f = fakeClient([{ verdict: "clear" }, { verdict: "clear" }], [new JudgeError("timeout", "x"), refl("呼ばれない")]);
    const out = await runJudge(textInput(), f.client, opts);
    expect(out.reflection).toBe("");
    expect(f.reflectionCalls).toHaveLength(1);
  });

  it("一言で JudgeError 以外の例外が出ても判定は成功", async () => {
    const f = fakeClient([{ verdict: "not_clear" }, { verdict: "not_clear" }], new TypeError("壊れた"));
    const out = await runJudge(textInput(), f.client, opts);
    expect(out.verdict).toBe("not_clear");
    expect(out.reflection).toBe("");
  });

  it("C X X は undecided(全票 invalid ではない)", async () => {
    const f = fakeClient([{ verdict: "clear" }, { verdict: "invalid" }, { verdict: "invalid" }]);
    const out = await runJudge(textInput(), f.client, opts);
    expect(out.verdict).toBe("undecided");
    expect(out.votes.map((v) => v.verdict)).toEqual(["clear", "invalid", "invalid"]);
    expect(out.votes[1]).toMatchObject({ observation: "", reason: "" });
  });

  it("1票の設定なら1回だけ呼ぶ", async () => {
    const f = fakeClient([{ verdict: "not_clear" }]);
    const out = await runJudge(textInput(1), f.client, opts);
    expect(out.verdict).toBe("not_clear");
    expect(f.judgeCalls).toHaveLength(1);
  });

  it("入力が不正なら invalid_input で、Ollama を呼ばない", async () => {
    const f = fakeClient([]);
    expect(await codeOf(runJudge({ ...textInput(), votes: 2 }, f.client, opts))).toBe("invalid_input");
    expect(f.judgeCalls).toHaveLength(0);
  });

  it("写真が読めなければ image_unreadable で、Ollama を呼ばない", async () => {
    const f = fakeClient([]);
    const input = { ...textInput(), evidence: { kind: "photo", image: new TextEncoder().encode("text") } };
    expect(await codeOf(runJudge(input, f.client, opts))).toBe("image_unreadable");
    expect(f.judgeCalls).toHaveLength(0);
  });

  it("写真は Base64 にして毎回同じものを送る", async () => {
    const image = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);
    const f = fakeClient([{ verdict: "clear" }, { verdict: "clear" }]);
    await runJudge({ ...textInput(), evidence: { kind: "photo", image } }, f.client, opts);
    const expected = Buffer.from(image).toString("base64");
    expect(f.judgeCalls.map((r) => r.messages[1]?.images)).toEqual([[expected], [expected]]);
  });

  it("票と全体の時間を記録する", async () => {
    const f = fakeClient([{ verdict: "clear" }]);
    const out = await runJudge(textInput(1), f.client, opts);
    expect(out.votes[0]?.elapsedMs).toBeGreaterThanOrEqual(0);
    expect(out.elapsedMs).toBeGreaterThanOrEqual(out.votes[0]?.elapsedMs ?? 0);
  });
});
