import { describe, expect, it } from "vitest";
import { fitSize, PhotoError } from "../resizeImage";

describe("fitSize (8.2)", () => {
  it("横長は長い辺を1024にする", () => {
    expect(fitSize(4032, 3024)).toEqual({ width: 1024, height: 768 });
  });
  it("縦長も長い辺を1024にする", () => {
    expect(fitSize(3024, 4032)).toEqual({ width: 768, height: 1024 });
  });
  it("小さい写真は拡大しない", () => {
    expect(fitSize(600, 400)).toEqual({ width: 600, height: 400 });
    expect(fitSize(1024, 10)).toEqual({ width: 1024, height: 10 });
  });
  it("極端に細長くても1ピクセル未満にしない", () => {
    expect(fitSize(100000, 10)).toEqual({ width: 1024, height: 1 });
  });
  it("大きさが0や不正なら読めない写真として扱う", () => {
    expect(() => fitSize(0, 100)).toThrow(PhotoError);
    expect(() => fitSize(Number.NaN, 100)).toThrow(PhotoError);
  });
});
