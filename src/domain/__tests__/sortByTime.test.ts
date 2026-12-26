import { describe, expect, it } from "vitest";
import { sortByTime } from "../schedule";
import type { Habit } from "../types";

const mk = (id: string, schedule: Habit["schedule"]): Habit => ({
  id,
  kind: "build",
  name: id,
  purpose: "",
  unit: "回",
  amount: 1,
  minAmount: 1,
  amountChangedOn: "2026-10-05",
  schedule,
  place: "自宅",
  how: "",
  status: "active",
  startedOn: "2026-10-05",
  createdAt: "2026-10-05T00:00:00+09:00",
});

describe("sortByTime", () => {
  it("時刻の早い順に並べ、時刻のない習慣は後ろに元の順で並べる", () => {
    const habits = [
      mk("cue1", { days: [1], cue: "夕食の後" }),
      mk("t20", { days: [1], time: "20:00" }),
      mk("cue2", { days: [1], cue: "起床の後" }),
      mk("t07", { days: [1], time: "07:30" }),
      mk("t09", { days: [1], time: "09:00", cue: "朝食の後" }),
    ];
    expect(sortByTime(habits).map((h) => h.id)).toEqual(["t07", "t09", "t20", "cue1", "cue2"]);
  });

  it("元の配列は変えない", () => {
    const habits = [mk("b", { days: [1], time: "20:00" }), mk("a", { days: [1], time: "07:00" })];
    sortByTime(habits);
    expect(habits.map((h) => h.id)).toEqual(["b", "a"]);
  });
});
