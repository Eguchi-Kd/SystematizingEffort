import { describe, expect, it, vi } from "vitest";
import { emitRecorded, RECORDED_TONES, RECORDED_VIBRATION } from "../feedback";

function deps() {
  return { playTones: vi.fn(), vibrate: vi.fn() };
}

describe("emitRecorded (記録した時の音と振動)", () => {
  it("設定がなければ、音も振動も出す(既定はどちらもオン)", () => {
    const d = deps();
    emitRecorded(undefined, d);
    expect(d.playTones).toHaveBeenCalledWith(RECORDED_TONES);
    expect(d.vibrate).toHaveBeenCalledWith(RECORDED_VIBRATION);
  });

  it("音を切っていれば音を出さない。振動は出す", () => {
    const d = deps();
    emitRecorded({ sound: false }, d);
    expect(d.playTones).not.toHaveBeenCalled();
    expect(d.vibrate).toHaveBeenCalled();
  });

  it("振動を切っていれば振動しない。音は出す", () => {
    const d = deps();
    emitRecorded({ haptics: false }, d);
    expect(d.vibrate).not.toHaveBeenCalled();
    expect(d.playTones).toHaveBeenCalled();
  });

  it("音や振動が使えない端末(iOS の振動など)でも止まらない", () => {
    expect(() =>
      emitRecorded(undefined, {
        playTones: () => {
          throw new Error("no audio");
        },
        vibrate: () => {
          throw new Error("no vibrate");
        },
      }),
    ).not.toThrow();
  });

  it("引数は記録の内容を受け取らない(結果で音を変えないため)", () => {
    expect(emitRecorded.length).toBeLessThanOrEqual(2);
  });
});
