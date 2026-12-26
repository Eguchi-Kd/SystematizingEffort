// 入力中の習慣が、どんな文になるかをその場で見せる(作成画面の手順3・編集画面)。
// まだ入れていない所は入力欄の例で埋め、薄い色で出す
import { intentionSegments, type IntentionDraft } from "../../domain/formatIntention";

export default function IntentionPreview({ draft }: { draft: IntentionDraft }) {
  return (
    <p className="rounded-2xl bg-surface-2 p-3 text-label" aria-live="polite" data-testid="intention-preview">
      {intentionSegments(draft).map((p, i) =>
        p.example ? (
          <span key={i} className="text-text-2" data-example="true">
            {p.text}
          </span>
        ) : (
          <span key={i}>{p.text}</span>
        ),
      )}
    </p>
  );
}
