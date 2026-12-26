// 習慣の作成・編集画面の入力と、項目ごとの「直してほしいこと」(HabitNewPage / HabitEditPage)
import type { CueSuffix } from "./cue";
import type { HabitKind, JudgeConfig, Persona } from "./types";

export interface HabitFormData {
  kind: HabitKind;
  name: string;
  replacesText: string;
  purpose: string;
  unit: string;
  amount: string;
  minAmount: string;
  days: number[];
  time: string;
  /** きっかけの名詞(「夕食」)。「の後」「の前」は cueSuffix */
  cueBase: string;
  cueSuffix: CueSuffix;
  place: string;
  how: string;
  commitmentNote: string;
  funNote: string;
}

export const emptyHabitForm: HabitFormData = {
  kind: "build",
  name: "",
  replacesText: "",
  purpose: "",
  unit: "",
  amount: "",
  minAmount: "",
  days: [],
  time: "",
  cueBase: "",
  cueSuffix: "の後",
  place: "",
  how: "",
  commitmentNote: "",
  funNote: "",
};

export type HabitField =
  | "replacesText"
  | "name"
  | "unit"
  | "amount"
  | "minAmount"
  | "purpose"
  | "days"
  | "time"
  | "cue"
  | "place"
  | "commitmentNote"
  | "criterion"
  | "selfImage";

/** 項目ごとの理由。項目の見出しの隣に赤い字で出す。空なら進める */
export type HabitFormErrors = Partial<Record<HabitField, string>>;

const len = (s: string) => [...s.trim()].length;
const REQUIRED = "入力してください";
const within = (n: number) => `${n}文字以内にしてください`;

function textError(value: string, max?: number): string | undefined {
  const n = len(value);
  if (n === 0) return REQUIRED;
  if (max !== undefined && n > max) return within(max);
  return undefined;
}

/**
 * その手順で次へ進めない理由を、項目ごとに返す。
 * 入力欄の maxLength で防いでいる長さも、念のため確かめる
 */
export function newHabitErrors(
  step: number,
  form: HabitFormData,
  persona?: Persona,
  judge?: JudgeConfig,
): HabitFormErrors {
  const e: HabitFormErrors = {};
  const put = (field: HabitField, message: string | undefined) => {
    if (message) e[field] = message;
  };
  switch (step) {
    case 1:
      if (form.kind === "replace") put("replacesText", textError(form.replacesText));
      break;
    case 2: {
      const amt = Number(form.amount) || 0;
      const minAmt = Number(form.minAmount) || 0;
      put("name", textError(form.name, 40));
      put("unit", textError(form.unit, 10));
      if (amt <= 0) put("amount", "1以上にしてください");
      if (minAmt < 1) put("minAmount", "1以上にしてください");
      else if (amt > 0 && minAmt > amt) put("minAmount", "1回の量以下にしてください");
      if (persona === "meaning") put("purpose", textError(form.purpose));
      break;
    }
    case 3:
      if (form.days.length === 0) put("days", "1つ以上選んでください");
      if (len(form.time) === 0 && len(form.cueBase) === 0) {
        put("time", "時刻かきっかけを入力してください");
        put("cue", "時刻かきっかけを入力してください");
      }
      put("place", textError(form.place, 40));
      if (persona === "regret") put("commitmentNote", textError(form.commitmentNote));
      break;
    case 4:
      if (judge?.enabled) {
        put("criterion", textError(judge.criterion, 200));
        put("selfImage", textError(judge.selfImage, 100));
      }
      break;
  }
  return e;
}

/** 編集画面用。全部の手順をまとめて確かめる */
export function habitFormErrors(
  form: HabitFormData,
  persona?: Persona,
  judge?: JudgeConfig,
): HabitFormErrors {
  return [1, 2, 3, 4].reduce<HabitFormErrors>(
    (acc, step) => ({ ...acc, ...newHabitErrors(step, form, persona, judge) }),
    {},
  );
}

export function hasErrors(errors: HabitFormErrors): boolean {
  return Object.keys(errors).length > 0;
}
