import type { Habit } from "./types";

const DAY_NAMES = ["日", "月", "火", "水", "木", "金", "土"];
/** 入力中の文で、まだ入れていない所 */
const BLANK = "…";

function formatDays(days: number[]): string {
  const sorted = [...days].sort((a, b) => a - b);

  if (sorted.length === 7) return "毎日";

  const weekdays = [1, 2, 3, 4, 5];
  if (
    sorted.length === 5 &&
    sorted.every((d, i) => d === weekdays[i])
  ) {
    return "平日";
  }

  const weekend = [0, 6];
  if (
    sorted.length === 2 &&
    sorted.every((d, i) => d === weekend[i])
  ) {
    return "土日";
  }

  return sorted.map((d) => DAY_NAMES[d]).join("・") + "曜";
}

/** 入力中の習慣。足りない所は「…」で埋めて文にする */
export interface IntentionDraft {
  replacesText?: string;
  days: number[];
  time?: string;
  cue?: string;
  place?: string;
  how?: string;
  name?: string;
  amount?: number;
  unit?: string;
}

/**
 * 「{やめたいこと}の代わりに、{曜日}の{時刻、きっかけ}に、{場所}で、{やり方}、{行動名}を{量}{単位}」。
 * 入力欄は、この文の穴にはまる形で入力するように作ってある(HabitNewPage / HabitEditPage)
 */
export function formatIntentionDraft(d: IntentionDraft): string {
  const parts: string[] = [];
  const v = (s: string | undefined) => (s && s.trim() ? s.trim() : BLANK);

  if (d.replacesText !== undefined) {
    parts.push(`${v(d.replacesText)}の代わりに、`);
  }

  const dayStr = d.days.length > 0 ? formatDays(d.days) : BLANK;
  const when = [d.time, d.cue].filter((s) => s && s.trim()).join("、");
  parts.push(`${dayStr}の${when || BLANK}に、`);

  parts.push(`${v(d.place)}で、`);

  if (d.how && d.how.trim()) {
    parts.push(`${d.how.trim()}、`);
  }

  const amount = d.amount && d.amount > 0 ? `${d.amount}${d.unit?.trim() ?? ""}` : BLANK;
  parts.push(`${v(d.name)}を${amount}`);

  return parts.join("");
}

export function formatIntention(habit: Habit): string {
  return formatIntentionDraft({
    replacesText: habit.kind === "replace" && habit.replacesText ? habit.replacesText : undefined,
    days: habit.schedule.days,
    time: habit.schedule.time,
    cue: habit.schedule.cue,
    place: habit.place,
    how: habit.how,
    name: habit.name,
    amount: habit.amount,
    unit: habit.unit,
  });
}
