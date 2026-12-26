import { afterEach, describe, expect, it } from "vitest";
import {
  BridgeUrlError,
  getBridgeUrl,
  normalizeBridgeUrl,
  setBridgeUrl,
} from "../bridgeUrl";

afterEach(() => localStorage.clear());

describe("normalizeBridgeUrl", () => {
  it.each([
    ["https://My-PC.tail1234.ts.net/SystematizingEffort/", "https://my-pc.tail1234.ts.net"],
    ["https://my-pc.tail1234.ts.net", "https://my-pc.tail1234.ts.net"],
    ["  my-pc.tail1234.ts.net  ", "https://my-pc.tail1234.ts.net"],
    ["http://127.0.0.1:8787/", "http://127.0.0.1:8787"],
    ["http://localhost:8787", "http://localhost:8787"],
  ])("%s を %s にそろえる", (input, expected) => {
    expect(normalizeBridgeUrl(input)).toBe(expected);
  });

  it.each(["http://my-pc.tail1234.ts.net", "ftp://x.ts.net", "https://user:pw@x.ts.net", "not a url at all"])(
    "%s は使えない(写真を暗号化せずに送らないため、https だけ)",
    (input) => {
      expect(() => normalizeBridgeUrl(input)).toThrow(BridgeUrlError);
    },
  );
});

describe("getBridgeUrl / setBridgeUrl", () => {
  it("保存したアドレスを返し、空で保存すると消す", () => {
    expect(getBridgeUrl()).toBeUndefined();
    setBridgeUrl("https://my-pc.tail1234.ts.net");
    expect(getBridgeUrl()).toBe("https://my-pc.tail1234.ts.net");
    setBridgeUrl(undefined);
    expect(getBridgeUrl()).toBeUndefined();
  });

  it("壊れた値が保存されていたら使わない", () => {
    localStorage.setItem("effort-system.bridgeUrl", "http://evil.example");
    expect(getBridgeUrl()).toBeUndefined();
  });
});
