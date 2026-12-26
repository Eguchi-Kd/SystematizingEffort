// 入力中の習慣が、どんな文になるかをその場で見せる(作成画面・編集画面)
import { formatIntentionDraft, type IntentionDraft } from "../../domain/formatIntention";

export default function IntentionPreview({ draft }: { draft: IntentionDraft }) {
  return (
    <div className="rounded-2xl bg-surface-2 p-3" aria-live="polite">
      <p className="text-caption text-text-2">できあがる文</p>
      <p className="text-label" data-testid="intention-preview">
        {formatIntentionDraft(draft)}
      </p>
    </div>
  );
}
