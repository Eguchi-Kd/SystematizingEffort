import { describe, expect, it } from "vitest";
import { formatIntention, intentionSegments } from "../formatIntention";
import type { Habit } from "../types";

function mkHabit(overrides: Partial<Habit> = {}): Habit {
  return {
    id: "h1",
    kind: "build",
    name: "ランニング",
    purpose: "",
    unit: "分",
    amount: 10,
    minAmount: 5,
    amountChangedOn: "2026-10-05",
    schedule: { days: [1, 3, 5], time: "20:00" },
    place: "ジム",
    how: "",
    status: "active",
    startedOn: "2026-10-05",
    createdAt: "2026-10-05T00:00:00+09:00",
    ...overrides,
  };
}

describe("formatIntention", () => {
  it("time のみ、how なし", () => {
    const h = mkHabit();
    expect(formatIntention(h)).toBe(
      "月・水・金曜の20:00にジムで、ランニングを10分",
    );
  });

  it("cue のみ", () => {
    const h = mkHabit({
      name: "英単語",
      unit: "個",
      amount: 10,
      schedule: { days: [0, 1, 2, 3, 4, 5, 6], cue: "夕食の後" },
      place: "リビング",
    });
    expect(formatIntention(h)).toBe(
      "毎日の夕食の後にリビングで、英単語を10個",
    );
  });

  it("全曜日は「毎日」", () => {
    const h = mkHabit({
      schedule: { days: [0, 1, 2, 3, 4, 5, 6], time: "07:00" },
    });
    expect(formatIntention(h)).toMatch(/^毎日の/);
  });

  it("平日は「平日」", () => {
    const h = mkHabit({
      schedule: { days: [1, 2, 3, 4, 5], time: "07:00" },
    });
    expect(formatIntention(h)).toMatch(/^平日の/);
  });

  it("土日は「土日」", () => {
    const h = mkHabit({
      schedule: { days: [0, 6], time: "10:00" },
    });
    expect(formatIntention(h)).toMatch(/^土日の/);
  });

  it("how があるとき。読点は場所の直後だけ", () => {
    const h = mkHabit({ how: "音楽を聴きながら" });
    expect(formatIntention(h)).toBe(
      "月・水・金曜の20:00にジムで、音楽を聴きながらランニングを10分",
    );
  });

  it("時刻ときっかけの両方があれば、読点を使わずに両方を入れる", () => {
    const h = mkHabit({ schedule: { days: [1, 3, 5], time: "20:00", cue: "夕食の後" } });
    expect(formatIntention(h)).toBe(
      "月・水・金曜の夕食の後の20:00にジムで、ランニングを10分",
    );
  });

  it("kind=replace のとき先頭に置き換え元", () => {
    const h = mkHabit({
      kind: "replace",
      replacesText: "寝る直前の夕食",
    });
    expect(formatIntention(h)).toMatch(/^寝る直前の夕食の代わりに月・水・金曜の/);
  });
});

describe("intentionSegments(入力中の文)", () => {
  const text = (d: Parameters<typeof intentionSegments>[0]) => intentionSegments(d).map((p) => p.text).join("");

  it("まだ入れていない所は例で埋め、例の所には印を付ける", () => {
    const parts = intentionSegments({ days: [], name: "読書" });
    expect(parts.map((p) => p.text).join("")).toBe("毎日の夕食の後に近所の公園で、読書を10分");
    expect(parts.filter((p) => p.example).map((p) => p.text)).toEqual(["毎日", "夕食の後", "近所の公園", "10分"]);
  });

  it("任意のやり方は、入れるまで出さない", () => {
    expect(text({ days: [1], time: "07:00", place: "公園", name: "散歩", amount: 20, unit: "分" })).toBe(
      "月曜の07:00に公園で、散歩を20分",
    );
  });

  it("やめたいことが空なら例で埋める", () => {
    expect(text({ replacesText: "", days: [1], time: "07:00", place: "公園", name: "散歩", amount: 20, unit: "分" })).toMatch(
      /^寝る前のスマホの代わりに月曜の/,
    );
  });

  it("全部そろうと formatIntention と同じ文になり、例の印はない", () => {
    const parts = intentionSegments({
      days: [0, 1, 2, 3, 4, 5, 6],
      cue: "夕食の後",
      place: "リビング",
      name: "英単語",
      amount: 10,
      unit: "個",
    });
    expect(parts.map((p) => p.text).join("")).toBe("毎日の夕食の後にリビングで、英単語を10個");
    expect(parts.some((p) => p.example)).toBe(false);
  });
});
