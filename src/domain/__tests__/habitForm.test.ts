import { describe, expect, it } from "vitest";
import { emptyHabitForm, habitFormErrors, newHabitErrors, type HabitFormData } from "../habitForm";

const step2Ok: HabitFormData = {
  ...emptyHabitForm,
  name: "ランニング",
  unit: "分",
  amount: "10",
  minAmount: "5",
};
const step3Ok: HabitFormData = { ...step2Ok, days: [1], time: "20:00", place: "ジム" };
const judge = {
  enabled: true,
  evidence: "photo" as const,
  criterion: "",
  selfImage: "",
  temperature: 0.7,
  votes: 3 as const,
};

describe("newHabitErrors(次へ進めない時の、項目ごとの理由)", () => {
  it("手順1: 「やめたい」でやめたいことが空なら理由を出す", () => {
    expect(newHabitErrors(1, emptyHabitForm)).toEqual({});
    expect(newHabitErrors(1, { ...emptyHabitForm, kind: "replace" })).toEqual({ replacesText: "入力してください" });
  });

  it("手順2: 足りない項目ごとに理由を出す", () => {
    expect(newHabitErrors(2, emptyHabitForm)).toEqual({
      name: "入力してください",
      unit: "入力してください",
      amount: "1以上にしてください",
      minAmount: "1以上にしてください",
    });
    expect(newHabitErrors(2, step2Ok)).toEqual({});
  });

  it("手順2: 絶対にできる量が1回の量より多ければ理由を出す", () => {
    expect(newHabitErrors(2, { ...step2Ok, minAmount: "20" })).toEqual({ minAmount: "1回の量以下にしてください" });
  });

  it("手順2: 「意味」のタイプは目的が必要", () => {
    expect(newHabitErrors(2, step2Ok, "meaning")).toEqual({ purpose: "入力してください" });
  });

  it("手順3: 足りない項目ごとに理由を出す。時刻ときっかけは両方に出す", () => {
    expect(newHabitErrors(3, step2Ok)).toEqual({
      days: "1つ以上選んでください",
      time: "時刻かきっかけを入力してください",
      cue: "時刻かきっかけを入力してください",
      place: "入力してください",
    });
    expect(newHabitErrors(3, step3Ok)).toEqual({});
    expect(newHabitErrors(3, { ...step3Ok, time: "", cueBase: "夕食" })).toEqual({});
  });

  it("手順3: 「後悔」のタイプは環境設計メモが必要", () => {
    expect(newHabitErrors(3, step3Ok, "regret")).toEqual({ commitmentNote: "入力してください" });
  });

  it("手順4: AI審判がオンなら、クリア条件となりたい自分が必要", () => {
    expect(newHabitErrors(4, step3Ok, undefined, judge)).toEqual({
      criterion: "入力してください",
      selfImage: "入力してください",
    });
    expect(newHabitErrors(4, step3Ok, undefined, { ...judge, enabled: false })).toEqual({});
    expect(newHabitErrors(4, step3Ok)).toEqual({});
  });
});

describe("habitFormErrors(編集画面: 全部の手順をまとめて確かめる)", () => {
  it("全手順の理由をまとめて返す", () => {
    expect(habitFormErrors({ ...step3Ok, name: "", place: "" }, undefined, judge)).toEqual({
      name: "入力してください",
      place: "入力してください",
      criterion: "入力してください",
      selfImage: "入力してください",
    });
    expect(habitFormErrors(step3Ok)).toEqual({});
  });
});
