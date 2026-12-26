import { describe, expect, it } from "vitest";
import { joinCue, splitCue } from "../cue";

describe("きっかけの組み立てと分解", () => {
  it("名詞と「の後」「の前」をつなぐ", () => {
    expect(joinCue("夕食", "の後")).toBe("夕食の後");
    expect(joinCue(" 歯みがき ", "の前")).toBe("歯みがきの前");
  });

  it("名詞が空なら空", () => {
    expect(joinCue("  ", "の後")).toBe("");
  });

  it("「の後」「の前」で終わる値は分ける", () => {
    expect(splitCue("夕食の後")).toEqual({ base: "夕食", suffix: "の後" });
    expect(splitCue("寝るの前")).toEqual({ base: "寝る", suffix: "の前" });
  });

  it("どちらでもない以前の値は、そのまま扱う(壊さない)", () => {
    expect(splitCue("起きたら")).toEqual({ base: "起きたら", suffix: "" });
    expect(joinCue("起きたら", "")).toBe("起きたら");
  });

  it("未設定は名詞が空で「の後」", () => {
    expect(splitCue(undefined)).toEqual({ base: "", suffix: "の後" });
  });
});
