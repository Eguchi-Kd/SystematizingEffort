// きっかけ(「夕食の後」など)を、名詞と「の後」「の前」に分けて入力するための関数。
// 説明文「{曜日}の{きっかけ}に、」に自然にはまる形だけを作る。保存する値は今まで通り1つの文字列

export const CUE_SUFFIXES = ["の後", "の前"] as const;
/** "" は、以前の版で自由に書いたきっかけを、そのまま残す時だけ使う */
export type CueSuffix = (typeof CUE_SUFFIXES)[number] | "";

export function joinCue(base: string, suffix: CueSuffix): string {
  const b = base.trim();
  return b ? `${b}${suffix}` : "";
}

export function splitCue(cue: string | undefined): { base: string; suffix: CueSuffix } {
  if (!cue) return { base: "", suffix: "の後" };
  for (const s of CUE_SUFFIXES) {
    if (cue.endsWith(s) && cue.length > s.length) {
      return { base: cue.slice(0, -s.length), suffix: s };
    }
  }
  return { base: cue, suffix: "" };
}
