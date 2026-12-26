// 習慣の作成画面の入力と、次へ進めない理由(HabitNewPage)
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

const len = (s: string) => [...s.trim()].length;

/**
 * その手順で次へ進めない理由。空なら進める。
 * 入力欄の maxLength で防いでいる長さも、念のため理由に含める
 */
export function newHabitBlockers(
  step: number,
  form: HabitFormData,
  persona?: Persona,
  judge?: JudgeConfig,
): string[] {
  const r: string[] = [];
  switch (step) {
    case 1:
      if (form.kind === "replace" && len(form.replacesText) === 0) r.push("やめたいことを入れてください");
      break;
    case 2: {
      const amt = Number(form.amount) || 0;
      const minAmt = Number(form.minAmount) || 0;
      if (len(form.name) === 0) r.push("何をするかを入れてください");
      else if (len(form.name) > 40) r.push("何をするかは40文字以内にしてください");
      if (len(form.unit) === 0) r.push("単位を入れてください");
      else if (len(form.unit) > 10) r.push("単位は10文字以内にしてください");
      if (amt <= 0) r.push("1回の量を1以上にしてください");
      if (minAmt < 1) r.push("絶対にできる量を1以上にしてください");
      else if (amt > 0 && minAmt > amt) r.push("絶対にできる量は、1回の量以下にしてください");
      if (persona === "meaning" && len(form.purpose) === 0) r.push("目的を入れてください");
      break;
    }
    case 3:
      if (form.days.length === 0) r.push("曜日を1つ以上選んでください");
      if (len(form.time) === 0 && len(form.cueBase) === 0) r.push("時刻かきっかけのどちらかを入れてください");
      if (len(form.place) === 0) r.push("場所を入れてください");
      else if (len(form.place) > 40) r.push("場所は40文字以内にしてください");
      if (persona === "regret" && len(form.commitmentNote) === 0) r.push("環境設計メモを入れてください");
      break;
    case 4:
      if (judge?.enabled) {
        const c = len(judge.criterion);
        const s = len(judge.selfImage);
        if (c === 0) r.push("AIの確認のクリア条件を入れてください");
        else if (c > 200) r.push("AIの確認のクリア条件は200文字以内にしてください");
        if (s === 0) r.push("AIの確認のなりたい自分を入れてください");
        else if (s > 100) r.push("AIの確認のなりたい自分は100文字以内にしてください");
      }
      break;
  }
  return r;
}
