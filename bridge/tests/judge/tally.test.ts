import { describe, expect, it } from "vitest";
import { tally } from "../../src/judge/tally.js";
import type { TallyResult, Verdict } from "../../src/judge/types.js";

const letter: Record<string, Verdict> = { C: "clear", N: "not_clear", U: "unsure", X: "invalid" };
const parse = (s: string): Verdict[] =>
  s === "" ? [] : s.split(" ").map((c) => {
    const v = letter[c];
    if (!v) throw new Error(`不明な記号: ${c}`);
    return v;
  });

// JUDGE_SPEC 7.1 の表
const table: [string, number, TallyResult][] = [
  ["", 3, "continue"],
  ["C", 1, "clear"],
  ["U", 1, "undecided"],
  ["C", 3, "continue"],
  ["C C", 3, "clear"],
  ["N N", 3, "not_clear"],
  ["C N", 3, "continue"],
  ["C N C", 3, "clear"],
  ["C N U", 3, "undecided"],
  ["U", 3, "continue"],
  ["U X", 3, "undecided"],
  ["C X", 3, "continue"],
  ["C X X", 3, "undecided"],
  ["C C N N", 5, "continue"],
  ["C C U U", 5, "continue"],
  ["C N U U", 5, "undecided"],
];

describe("tally (7.1)", () => {
  it.each(table)("票「%s」planned %i → %s", (votes, planned, expected) => {
    expect(tally(parse(votes), planned)).toBe(expected);
  });

  // 7.1 にない追加:N が1票で決まる場合と、5票で過半数3に届く場合
  it("N, planned 1 → not_clear", () => {
    expect(tally(parse("N"), 1)).toBe("not_clear");
  });
  it("C C N C, planned 5 → clear", () => {
    expect(tally(parse("C C N C"), 5)).toBe("clear");
  });
});
