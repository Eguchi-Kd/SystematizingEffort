import { describe, expect, it } from "vitest";
import { checkImage, MAX_IMAGE_BYTES } from "../../src/judge/image.js";
import { JudgeError } from "../../src/judge/types.js";

const JPEG_HEAD = [0xff, 0xd8, 0xff, 0xe0];
const PNG_HEAD = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

function withHead(head: number[], size: number): Uint8Array {
  const buf = new Uint8Array(size);
  buf.set(head);
  return buf;
}

function codeOf(fn: () => unknown): string | undefined {
  try {
    fn();
  } catch (e) {
    return e instanceof JudgeError ? e.code : "not-judge-error";
  }
  return undefined;
}

describe("checkImage (7.3)", () => {
  it("空 → image_unreadable", () => {
    expect(codeOf(() => checkImage(new Uint8Array(0)))).toBe("image_unreadable");
  });

  it("10MBちょうど → 成功", () => {
    expect(MAX_IMAGE_BYTES).toBe(10 * 1024 * 1024);
    expect(checkImage(withHead(JPEG_HEAD, MAX_IMAGE_BYTES))).toBe("image/jpeg");
  });

  it("10MB+1バイト → image_unreadable", () => {
    expect(codeOf(() => checkImage(withHead(JPEG_HEAD, MAX_IMAGE_BYTES + 1)))).toBe("image_unreadable");
  });

  it("中身がテキスト → image_unreadable", () => {
    const text = new TextEncoder().encode("これは写真ではありません");
    expect(codeOf(() => checkImage(text))).toBe("image_unreadable");
  });

  it("JPEG → image/jpeg", () => {
    expect(checkImage(withHead(JPEG_HEAD, 100))).toBe("image/jpeg");
  });

  it("PNG → image/png", () => {
    expect(checkImage(withHead(PNG_HEAD, 100))).toBe("image/png");
  });

  it("先頭が途中で切れた PNG の印 → image_unreadable", () => {
    expect(codeOf(() => checkImage(new Uint8Array(PNG_HEAD.slice(0, 4))))).toBe("image_unreadable");
  });
});
