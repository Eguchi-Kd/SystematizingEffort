import { describe, expect, it } from "vitest";
import { parseReflection, parseVote } from "../../src/judge/parseVote.js";
import { JudgeError } from "../../src/judge/types.js";

const good = '{"observation":"床に物がない","verdict":"clear","reason":"床に物が落ちていないため。"}';

function body(content: string, extra: Record<string, unknown> = {}) {
  return {
    model: "qwen3.5:9b",
    message: { role: "assistant", content, ...extra },
    done: true,
    done_reason: "stop",
  };
}

const invalid = { verdict: "invalid", observation: "", reason: "" };

describe("parseVote (7.2)", () => {
  it("content が正しいJSON → その判定", () => {
    expect(parseVote(body(good))).toEqual({
      verdict: "clear",
      observation: "床に物がない",
      reason: "床に物が落ちていないため。",
    });
  });

  it("content がコードブロックで囲まれたJSON → その判定", () => {
    expect(parseVote(body("```json\n" + good + "\n```")).verdict).toBe("clear");
    expect(parseVote(body("  ```\n" + good + "\n```  ")).verdict).toBe("clear");
  });

  it("JSONの前後に文章がある → その判定", () => {
    expect(parseVote(body("判定します。\n" + good + "\n以上です。")).verdict).toBe("clear");
  });

  it("content が空、thinking 全体が正しいJSON → その判定", () => {
    expect(parseVote(body("", { thinking: good })).verdict).toBe("clear");
    expect(parseVote(body("  \n", { thinking: "```json\n" + good + "\n```" })).verdict).toBe("clear");
  });

  it("content が空、thinking が文章の中にJSONを含む → invalid", () => {
    expect(parseVote(body("", { thinking: "考え中… " + good + " でよさそう" }))).toEqual(invalid);
  });

  it.each(['"CLEAR"', '"yes"', '"Clear"', "true", "null"])("verdict が %s → invalid", (v) => {
    const content = `{"observation":"見えた","verdict":${v},"reason":"理由。"}`;
    expect(parseVote(body(content))).toEqual(invalid);
  });

  it("reason がない、または空 → invalid", () => {
    expect(parseVote(body('{"observation":"見えた","verdict":"clear"}'))).toEqual(invalid);
    expect(parseVote(body('{"observation":"見えた","verdict":"clear","reason":""}'))).toEqual(invalid);
    expect(parseVote(body('{"observation":"見えた","verdict":"clear","reason":"  "}'))).toEqual(invalid);
  });

  it("done_reason が length → invalid", () => {
    expect(parseVote({ ...body(good), done_reason: "length" })).toEqual(invalid);
  });

  it("thinking に文章、content に正しいJSON → content の判定", () => {
    const thinking = '{"observation":"x","verdict":"not_clear","reason":"y"} と迷ったが';
    expect(parseVote(body(good, { thinking })).verdict).toBe("clear");
  });

  it("content が「クリアです」だけ → invalid", () => {
    expect(parseVote(body("クリアです"))).toEqual(invalid);
  });

  it("応答全体がJSONでない → ollama_http_error", () => {
    expect(() => parseVote("<html>not json</html>")).toThrow(JudgeError);
    try {
      parseVote("<html>not json</html>");
    } catch (e) {
      expect(e).toBeInstanceOf(JudgeError);
      expect((e as JudgeError).code).toBe("ollama_http_error");
    }
  });

  // ---- 7.2 にない追加(cpp-judge のテストから) ----

  it("observation が空 → invalid", () => {
    expect(parseVote(body('{"observation":"","verdict":"clear","reason":"理由。"}'))).toEqual(invalid);
  });

  it("unsure も有効な票", () => {
    const content = '{"observation":"暗くて見えない","verdict":"unsure","reason":"確認できないため。"}';
    expect(parseVote(body(content)).verdict).toBe("unsure");
  });

  // ---- 追加:形の崩れた応答 ----

  it("応答全体が文字列のJSONなら、読んでから判定する", () => {
    expect(parseVote(JSON.stringify(body(good))).verdict).toBe("clear");
  });

  it.each([null, 42, ["a"], true])("応答がオブジェクトでない(%s) → ollama_http_error", (b) => {
    try {
      parseVote(b);
      expect.unreachable();
    } catch (e) {
      expect((e as JudgeError).code).toBe("ollama_http_error");
    }
  });

  it("message がない → invalid", () => {
    expect(parseVote({ done: true, done_reason: "stop" })).toEqual(invalid);
  });

  it("content が配列などの文字列でない値 → invalid", () => {
    expect(parseVote({ message: { content: ["x"] }, done_reason: "stop" })).toEqual(invalid);
  });

  it("最初の { から最後の } までがJSONでない → invalid", () => {
    expect(parseVote(body('前置き {"observation": 壊れた } 後ろ'))).toEqual(invalid);
  });

  it("JSONが配列 → invalid", () => {
    expect(parseVote(body("[" + good + "]"))).toEqual(invalid);
  });
});

describe("parseReflection (4.4, 4.3 と同じ読み取り)", () => {
  const ref = (content: string, extra: Record<string, unknown> = {}) => body(content, extra);

  it("正しいJSON → 一言", () => {
    expect(parseReflection(ref('{"reflection":"床を片付けて、すぐ使える部屋に近づきました。"}'))).toBe(
      "床を片付けて、すぐ使える部屋に近づきました。",
    );
  });

  it("前後の空白は除く", () => {
    expect(parseReflection(ref('{"reflection":"  一言。 "}'))).toBe("一言。");
  });

  it("コードブロックと前後の文章は外す", () => {
    expect(parseReflection(ref('はい\n```json\n{"reflection":"一言。"}\n```'))).toBe("一言。");
  });

  it("content が空なら thinking 全体だけを読む", () => {
    expect(parseReflection(ref("", { thinking: '{"reflection":"一言。"}' }))).toBe("一言。");
    expect(parseReflection(ref("", { thinking: '案: {"reflection":"一言。"}' }))).toBe("");
  });

  it("空、型違い、done_reason が length → 空文字", () => {
    expect(parseReflection(ref('{"reflection":""}'))).toBe("");
    expect(parseReflection(ref('{"reflection":3}'))).toBe("");
    expect(parseReflection({ ...ref('{"reflection":"一言。"}'), done_reason: "length" })).toBe("");
    expect(parseReflection(ref("一言です"))).toBe("");
  });

  it("応答全体がJSONでない → ollama_http_error", () => {
    expect(() => parseReflection("not json")).toThrow(JudgeError);
  });
});
