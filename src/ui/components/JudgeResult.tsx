// 判定の結果(JUDGE_SPEC 8.3)。表示の順番:なりたい自分(一番大きく)→ 自分像への一言 → 判定と理由 → 票の内訳(折りたたみ)
// 点数、バッジ、紙吹雪、音は使わない
import { db } from "../../db/db";
import { finalVerdictOf, setUserVerdict } from "../../db/repo";
import type { Judgement } from "../../domain/types";
import { VERDICT_LABEL } from "../../judge/messages";

export default function JudgeResult({ judgement }: { judgement: Judgement }) {
  const verdict = finalVerdictOf(judgement);
  if (judgement.status !== "done" || verdict === undefined) return null;
  const edited =
    judgement.userVerdict !== undefined &&
    judgement.userVerdict !== judgement.aiVerdict;
  const votes = judgement.votes;

  return (
    <div className="space-y-2" data-testid="judge-result">
      <p
        className="text-h2"
        data-testid="judge-self-image"
      >
        {judgement.configSnapshot.selfImage}
      </p>
      {judgement.reflection ? (
        <p
          className="text-sm"
          data-testid="judge-reflection"
        >
          {judgement.reflection}
        </p>
      ) : null}
      <div data-testid="judge-verdict">
        <p className="text-label">
          {VERDICT_LABEL[verdict]}
          {edited ? "(自分で直しました)" : ""}
        </p>
        {judgement.reason ? (
          <p className="text-caption text-text-2">
            {judgement.reason}
          </p>
        ) : null}
      </div>
      {votes ? (
        <details
          className="text-caption text-text-2"
          data-testid="judge-votes"
        >
          <summary className="cursor-pointer">票の内訳</summary>
          <p>
            できていた {votes.clear}・まだ {votes.notClear}・判断できない{" "}
            {votes.unsure}・読み取れない {votes.invalid}
            {edited && judgement.aiVerdict
              ? `(AIの判定: ${VERDICT_LABEL[judgement.aiVerdict]})`
              : ""}
          </p>
        </details>
      ) : null}
      <div className="flex gap-2">
        <button
          onClick={() => void setUserVerdict(judgement.id, "clear", db)}
          className="rounded-full border-2 border-border bg-surface-2 px-3 py-1 text-caption"
          aria-pressed={verdict === "clear"}
        >
          できた
        </button>
        <button
          onClick={() => void setUserVerdict(judgement.id, "not_clear", db)}
          className="rounded-full border-2 border-border bg-surface-2 px-3 py-1 text-caption"
          aria-pressed={verdict === "not_clear"}
        >
          まだ
        </button>
      </div>
    </div>
  );
}
