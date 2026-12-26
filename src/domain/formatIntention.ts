import type { Habit } from "./types";

const DAY_NAMES = ["日", "月", "火", "水", "木", "金", "土"];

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

/**
 * 入力欄の例。入力欄の「例: 〜」と、入力中の文で、まだ入れていない所を埋めるのに使う。
 * 曜日は入力欄に例がないので、文では「毎日」で埋める
 */
export const HABIT_EXAMPLES = {
  replacesText: "寝る前のスマホ",
  name: "ランニング",
  amount: "10",
  unit: "分",
  days: "毎日",
  cueBase: "夕食",
  cue: "夕食の後",
  place: "近所の公園",
  how: "音楽を聴きながら",
} as const;

/** 入力中の習慣 */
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

/** 文の一部。example は、まだ入れていない所を例で埋めた部分 */
export interface IntentionSegment {
  text: string;
  example: boolean;
}

/**
 * 「{やめたいこと}の代わりに{曜日}の{きっかけの時刻}に{場所}で、{やり方}{何を}を{量}{単位}」。
 * 読点は場所の直後だけに置く。まだ入れていない所は例で埋める(任意のやり方は、入れるまで出さない)
 */
export function intentionSegments(d: IntentionDraft): IntentionSegment[] {
  const parts: IntentionSegment[] = [];
  const lit = (text: string) => parts.push({ text, example: false });
  const val = (value: string | undefined, example: string) => {
    const t = value?.trim();
    parts.push(t ? { text: t, example: false } : { text: example, example: true });
  };

  if (d.replacesText !== undefined) {
    val(d.replacesText, HABIT_EXAMPLES.replacesText);
    lit("の代わりに");
  }

  val(d.days.length > 0 ? formatDays(d.days) : "", HABIT_EXAMPLES.days);
  lit("の");
  const time = d.time?.trim();
  const cue = d.cue?.trim();
  // 両方ある時は「夕食の後の20:00」。読点を使わない
  val(time && cue ? `${cue}の${time}` : (time || cue), HABIT_EXAMPLES.cue);
  lit("に");

  val(d.place, HABIT_EXAMPLES.place);
  lit("で、");

  const how = d.how?.trim();
  if (how) lit(how);

  val(d.name, HABIT_EXAMPLES.name);
  lit("を");
  const unit = d.unit?.trim();
  const amount = d.amount && d.amount > 0 ? d.amount : undefined;
  if (amount !== undefined && unit) lit(`${amount}${unit}`);
  else val(amount !== undefined ? `${amount}${HABIT_EXAMPLES.unit}` : "", `${HABIT_EXAMPLES.amount}${unit || HABIT_EXAMPLES.unit}`);

  return parts;
}

export function formatIntention(habit: Habit): string {
  return intentionSegments({
    replacesText: habit.kind === "replace" && habit.replacesText ? habit.replacesText : undefined,
    days: habit.schedule.days,
    time: habit.schedule.time,
    cue: habit.schedule.cue,
    place: habit.place,
    how: habit.how,
    name: habit.name,
    amount: habit.amount,
    unit: habit.unit,
  })
    .map((p) => p.text)
    .join("");
}
