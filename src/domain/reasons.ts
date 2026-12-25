import { addDays } from "./dates";
import { isScheduled } from "./schedule";
import type { Habit, LocalDate, Log } from "./types";

export function pendingReasonPrompts(
  habits: Habit[],
  logs: Log[],
  today: LocalDate,
  /** 確認中の AI審判がある「習慣id:日付」。ここに含まれる日は聞かない(JUDGE_SPEC 8.4) */
  pendingJudgements: ReadonlySet<string> = new Set(),
): { habitId: string; date: LocalDate }[] {
  const logSet = new Set(logs.map((l) => `${l.habitId}:${l.date}`));
  const result: { habitId: string; date: LocalDate }[] = [];

  for (const habit of habits) {
    if (habit.status !== "active") continue;
    for (let i = -3; i <= -1; i++) {
      const date = addDays(today, i);
      if (
        isScheduled(habit, date) &&
        !logSet.has(`${habit.id}:${date}`) &&
        !pendingJudgements.has(`${habit.id}:${date}`)
      ) {
        result.push({ habitId: habit.id, date });
      }
    }
  }

  return result;
}
