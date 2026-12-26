import { describe, expect, it } from "vitest";
import { emptyHabitForm, newHabitBlockers, type HabitFormData } from "../habitForm";

const step2Ok: HabitFormData = {
  ...emptyHabitForm,
  name: "ランニング",
  unit: "分",
  amount: "10",
  minAmount: "5",
};
const step3Ok: HabitFormData = { ...step2Ok, days: [1], time: "20:00", place: "ジム" };

describe("newHabitBlockers(次へ進めない理由)", () => {
  it("手順1: 「やめたい」でやめたいことが空なら理由を出す", () => {
    expect(newHabitBlockers(1, emptyHabitForm)).toEqual([]);
    expect(newHabitBlockers(1, { ...emptyHabitForm, kind: "replace" })).toEqual([
      "やめたいことを入れてください",
    ]);
  });

  it("手順2: 足りない項目ごとに理由を出す", () => {
    expect(newHabitBlockers(2, emptyHabitForm)).toEqual([
      "何をするかを入れてください",
      "単位を入れてください",
      "1回の量を1以上にしてください",
      "絶対にできる量を1以上にしてください",
    ]);
    expect(newHabitBlockers(2, step2Ok)).toEqual([]);
  });

  it("手順2: 絶対にできる量が1回の量より多ければ理由を出す", () => {
    expect(newHabitBlockers(2, { ...step2Ok, minAmount: "20" })).toEqual([
      "絶対にできる量は、1回の量以下にしてください",
    ]);
  });

  it("手順2: 「意味」のタイプは目的が必要", () => {
    expect(newHabitBlockers(2, step2Ok, "meaning")).toEqual(["目的を入れてください"]);
  });

  it("手順3: 足りない項目ごとに理由を出す", () => {
    expect(newHabitBlockers(3, step2Ok)).toEqual([
      "曜日を1つ以上選んでください",
      "時刻かきっかけのどちらかを入れてください",
      "場所を入れてください",
    ]);
    expect(newHabitBlockers(3, step3Ok)).toEqual([]);
    expect(newHabitBlockers(3, { ...step3Ok, time: "", cueBase: "夕食" })).toEqual([]);
  });

  it("手順3: 「後悔」のタイプは環境設計メモが必要", () => {
    expect(newHabitBlockers(3, step3Ok, "regret")).toEqual(["環境設計メモを入れてください"]);
  });

  it("手順4: AI審判がオンなら、クリア条件となりたい自分が必要", () => {
    const judge = {
      enabled: true,
      evidence: "photo" as const,
      criterion: "",
      selfImage: "",
      temperature: 0.7,
      votes: 3 as const,
    };
    expect(newHabitBlockers(4, step3Ok, undefined, judge)).toEqual([
      "AIの確認のクリア条件を入れてください",
      "AIの確認のなりたい自分を入れてください",
    ]);
    expect(newHabitBlockers(4, step3Ok, undefined, { ...judge, enabled: false })).toEqual([]);
    expect(newHabitBlockers(4, step3Ok)).toEqual([]);
  });
});
