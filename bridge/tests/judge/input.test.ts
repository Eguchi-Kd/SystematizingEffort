import { describe, expect, it } from "vitest";
import { countChars, JudgeError, parseJudgeInput } from "../../src/judge/types.js";

const base = () => ({
  evidence: { kind: "text", text: "床の物を棚に戻した" } as Record<string, unknown>,
  criterion: "床に物が落ちていない",
  selfImage: "部屋をすぐ使える状態に保てる人",
  temperature: 0.7,
  votes: 3,
});

function codeOf(value: unknown): string | undefined {
  try {
    parseJudgeInput(value);
  } catch (e) {
    return e instanceof JudgeError ? e.code : "not-judge-error";
  }
  return undefined;
}

describe("parseJudgeInput (3.3)", () => {
  it("正しい入力は通り、前後の空白を除く", () => {
    const v = parseJudgeInput({ ...base(), criterion: "  床に物が落ちていない \n" });
    expect(v.criterion).toBe("床に物が落ちていない");
  });

  it("写真の入力は Uint8Array を受け付ける", () => {
    const v = parseJudgeInput({ ...base(), evidence: { kind: "photo", image: new Uint8Array([1]) } });
    expect(v.evidence.kind).toBe("photo");
  });

  it.each<[string, (b: ReturnType<typeof base>) => unknown]>([
    ["オブジェクトでない", () => "x"],
    ["votes が 2", (b) => ({ ...b, votes: 2 })],
    ["votes が文字列", (b) => ({ ...b, votes: "3" })],
    ["temperature が 1.5 を超える", (b) => ({ ...b, temperature: 1.6 })],
    ["temperature が負", (b) => ({ ...b, temperature: -0.1 })],
    ["temperature が NaN", (b) => ({ ...b, temperature: Number.NaN })],
    ["temperature が 0 で votes が 3", (b) => ({ ...b, temperature: 0 })],
    ["criterion が空", (b) => ({ ...b, criterion: "" })],
    ["criterion が空白だけ", (b) => ({ ...b, criterion: "   " })],
    ["criterion が 201 文字", (b) => ({ ...b, criterion: "あ".repeat(201) })],
    ["selfImage が 101 文字", (b) => ({ ...b, selfImage: "a".repeat(101) })],
    ["text が 1001 文字", (b) => ({ ...b, evidence: { kind: "text", text: "a".repeat(1001) } })],
    ["text が空", (b) => ({ ...b, evidence: { kind: "text", text: "" } })],
    ["kind が不明", (b) => ({ ...b, evidence: { kind: "video" } })],
    ["写真が Uint8Array でない", (b) => ({ ...b, evidence: { kind: "photo", image: "AAAA" } })],
  ])("%s → invalid_input", (_name, make) => {
    expect(codeOf(make(base()))).toBe("invalid_input");
  });

  it("境界:criterion 200文字、selfImage 100文字、text 1000文字は通る", () => {
    expect(
      codeOf({
        ...base(),
        criterion: "あ".repeat(200),
        selfImage: "い".repeat(100),
        evidence: { kind: "text", text: "う".repeat(1000) },
      }),
    ).toBeUndefined();
  });

  it("温度0・1票、温度1.5・5票は通る", () => {
    expect(codeOf({ ...base(), temperature: 0, votes: 1 })).toBeUndefined();
    expect(codeOf({ ...base(), temperature: 1.5, votes: 5 })).toBeUndefined();
  });

  it("前後の空白は文字数に入れない", () => {
    expect(codeOf({ ...base(), criterion: " " + "あ".repeat(200) + " " })).toBeUndefined();
  });

  it("文字数は絵文字や日本語でも1文字ずつ数える", () => {
    expect(countChars("😀あa")).toBe(3);
    expect(codeOf({ ...base(), selfImage: "😀".repeat(100) })).toBeUndefined();
    expect(codeOf({ ...base(), selfImage: "😀".repeat(101) })).toBe("invalid_input");
  });

  it("エラーの文に入力の中身を含めない(ログに残さないため)", () => {
    try {
      parseJudgeInput({ ...base(), selfImage: "秘密の自分像".repeat(30) });
      expect.unreachable();
    } catch (e) {
      expect((e as Error).message).not.toContain("秘密の自分像");
    }
  });
});
