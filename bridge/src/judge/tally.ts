// 多数決(JUDGE_SPEC 5.3)。通信もファイル操作もしない純粋な関数
import type { TallyResult, Verdict } from "./types.js";

/**
 * 途中経過を返す。unsure と invalid はどちらの票にも数えない。
 * 分母は有効票ではなく常に planned(無効票が多いのに1票だけでクリアになるのを防ぐ)
 */
export function tally(votes: Verdict[], planned: number): TallyResult {
  const majority = Math.floor(planned / 2) + 1;
  const clear = votes.filter((v) => v === "clear").length;
  const notClear = votes.filter((v) => v === "not_clear").length;
  if (clear >= majority) return "clear";
  if (notClear >= majority) return "not_clear";
  const remaining = Math.max(planned - votes.length, 0);
  if (clear + remaining < majority && notClear + remaining < majority) return "undecided";
  return "continue";
}
