import { describe, expect, it } from "vitest";
import { chooseSetting, computeMetrics, type Sample, type SettingMetrics } from "../../src/eval/metrics.js";

const s = (
  photo: string,
  truth: "clear" | "not_clear",
  verdict: Sample["verdict"],
  repeat = 1,
  elapsedMs = 1000,
): Sample => ({ setting: "t0.7-v3", condition: "c", photo, truth, repeat, verdict, elapsedMs });

describe("computeMetrics (10章)", () => {
  it("誤ってクリア・誤って未達成・判断できない・正解率・時間を数える", () => {
    const samples: Sample[] = [
      s("c1", "clear", "clear", 1, 1000),
      s("c2", "clear", "not_clear", 1, 2000),
      s("c3", "clear", "undecided", 1, 3000),
      s("c4", "clear", "clear", 1, 4000),
      s("n1", "not_clear", "not_clear", 1, 5000),
      s("n2", "not_clear", "clear", 1, 6000),
      s("n3", "not_clear", "not_clear", 1, 7000),
      s("n4", "not_clear", "error", 1, 8000),
    ];
    const m = computeMetrics(samples);
    expect(m).toMatchObject({
      setting: "t0.7-v3",
      total: 8,
      // not_clear の4件のうち、clear と判定した1件(error は分母に入れる)
      falseClearRate: 1 / 4,
      // clear の4件のうち、not_clear と判定した1件
      falseNotClearRate: 1 / 4,
      undecidedRate: 1 / 8,
      errorRate: 1 / 8,
      accuracy: 4 / 8,
      medianMs: 4500,
      maxMs: 8000,
    });
  });

  it("同じ写真を3回測って結果が変わった割合", () => {
    const samples = [
      ...[1, 2, 3].map((r) => s("a", "clear", "clear", r)),
      s("b", "clear", "clear", 1),
      s("b", "clear", "undecided", 2),
      s("b", "clear", "clear", 3),
      ...[1, 2, 3].map((r) => s("c", "not_clear", "not_clear", r)),
      ...[1, 2, 3].map((r) => s("d", "not_clear", "clear", r)),
    ];
    const m = computeMetrics(samples);
    expect(m.unstableRate).toBe(1 / 4);
    expect(m.photos).toBe(4);
  });

  it("1回しか測っていない写真は、変わった割合の分母に入れない", () => {
    const m = computeMetrics([s("a", "clear", "clear", 1), ...[1, 2].map((r) => s("b", "clear", "clear", r))]);
    expect(m.unstableRate).toBe(0);
  });
});

describe("chooseSetting (10章の採用の基準)", () => {
  const m = (setting: string, accuracy: number, falseClearRate: number, medianMs: number): SettingMetrics => ({
    setting,
    total: 20,
    photos: 20,
    accuracy,
    falseClearRate,
    falseNotClearRate: 0,
    undecidedRate: 0,
    errorRate: 0,
    unstableRate: 0,
    medianMs,
    maxMs: medianMs,
  });

  it("誤ってクリアが10%以下・正解率80%以上・中央値5分以内のうち、正解率が一番高いもの", () => {
    const r = chooseSetting([m("t0-v1", 0.85, 0.1, 30_000), m("t0.3-v3", 0.9, 0.05, 90_000), m("t0.7-v3", 0.95, 0.15, 90_000)]);
    expect(r.chosen?.setting).toBe("t0.3-v3");
    expect(r.rejected.map((x) => x.setting)).toEqual(["t0.7-v3"]);
  });

  it("正解率が同じなら速い方", () => {
    expect(chooseSetting([m("t0.3-v3", 0.9, 0, 90_000), m("t0-v1", 0.9, 0, 30_000)]).chosen?.setting).toBe("t0-v1");
  });

  it("中央値が5分を超える設定は選ばない", () => {
    expect(chooseSetting([m("slow", 0.95, 0, 5 * 60_000 + 1), m("ok", 0.8, 0, 5 * 60_000)]).chosen?.setting).toBe("ok");
  });

  it("どれも満たさなければ選ばない(先にクリア条件の文を見直す)", () => {
    const r = chooseSetting([m("a", 0.79, 0, 1), m("b", 0.9, 0.11, 1)]);
    expect(r.chosen).toBeUndefined();
    expect(r.rejected).toHaveLength(2);
  });
});

describe("imageSize", () => {
  it("PNG と JPEG の大きさを読む", async () => {
    const { imageSize } = await import("../../src/eval/main.js");
    const png = new Uint8Array(24);
    png.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    new DataView(png.buffer).setUint32(16, 4032);
    new DataView(png.buffer).setUint32(20, 3024);
    expect(imageSize(png)).toEqual({ width: 4032, height: 3024 });
    // SOI, APP0(長さ4), SOF0(高さ 400, 幅 600)
    const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x04, 0x00, 0x00, 0xff, 0xc0, 0x00, 0x11, 0x08, 0x01, 0x90, 0x02, 0x58, 0x03]);
    expect(imageSize(jpeg)).toEqual({ width: 600, height: 400 });
    expect(imageSize(new TextEncoder().encode("not an image"))).toBeUndefined();
  });
});
