import { addDays, diffDays, weekdayOf } from "./dates";
import type { Habit, LocalDate } from "./types";

export function isScheduled(habit: Habit, date: LocalDate): boolean {
  if (date < habit.startedOn) return false;
  if (habit.endedOn && date > habit.endedOn) return false;
  return habit.schedule.days.includes(weekdayOf(date));
}

export function scheduledDates(
  habit: Habit,
  from: LocalDate,
  to: LocalDate,
): LocalDate[] {
  const result: LocalDate[] = [];
  const days = diffDays(to, from);
  for (let i = 0; i <= days; i++) {
    const d = addDays(from, i);
    if (isScheduled(habit, d)) {
      result.push(d);
    }
  }
  return result;
}

/**
 * 習慣を時刻の早い順に並べる(きょうの道)。時刻のない習慣(きっかけだけ)は後ろに、元の順のまま置く。
 * 元の配列は変えない
 */
export function sortByTime(habits: Habit[]): Habit[] {
  return habits
    .map((h, i) => ({ h, i }))
    .sort((a, b) => {
      const ta = a.h.schedule.time;
      const tb = b.h.schedule.time;
      if (ta && tb && ta !== tb) return ta < tb ? -1 : 1;
      if (ta && !tb) return -1;
      if (!ta && tb) return 1;
      return a.i - b.i;
    })
    .map(({ h }) => h);
}
