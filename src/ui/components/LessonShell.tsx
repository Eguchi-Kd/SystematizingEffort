import { useState, type ReactNode } from "react";
import BottomSheet from "./BottomSheet";
import Button, { type ButtonVariant } from "./Button";

interface LessonShellProps {
  step: number;
  total: number;
  title: ReactNode;
  children?: ReactNode;
  onClose: () => void;
  /** 入力があるとき、閉じる前に「やめると入力は消えます」を出す */
  dirty?: boolean;
  /** 前のステップに戻る。最初のステップでは渡さない */
  onBack?: () => void;
  primaryLabel?: string;
  primaryDisabled?: boolean;
  primaryVariant?: ButtonVariant;
  onPrimary?: () => void;
  /** 主ボタンの上に置くもの(補助のボタンなど) */
  footer?: ReactNode;
  /** 問いの上に置く案内役など */
  lead?: ReactNode;
}

/** 1画面1問の枠。上に閉じると進み具合、中に問い、下に固定の主ボタン */
export default function LessonShell({
  step,
  total,
  title,
  children,
  onClose,
  dirty = false,
  onBack,
  primaryLabel,
  primaryDisabled = false,
  primaryVariant = "primary",
  onPrimary,
  footer,
  lead,
}: LessonShellProps) {
  const [leaving, setLeaving] = useState(false);
  return (
    <main className="flex min-h-dvh flex-col bg-bg" data-testid="lesson-shell">
      <header className="flex items-center gap-3 px-4 pt-[max(8px,env(safe-area-inset-top))]">
        <button
          type="button"
          aria-label="閉じる"
          className="flex size-12 items-center justify-center rounded-2xl text-2xl font-bold text-text-2"
          onClick={() => (dirty ? setLeaving(true) : onClose())}
        >
          ×
        </button>
        <div
          className="flex flex-1 gap-1"
          role="progressbar"
          aria-valuemin={1}
          aria-valuemax={total}
          aria-valuenow={step}
          aria-label={`${step}/${total}`}
        >
          {Array.from({ length: total }, (_, i) => (
            <span key={i} className={`h-3 flex-1 rounded-full ${i < step ? "bg-primary" : "bg-surface-2"}`} />
          ))}
        </div>
        <span className="min-w-10 text-right text-caption text-text-2">
          {step}/{total}
        </span>
      </header>
      <section className="flex flex-1 flex-col gap-5 px-4 pt-6 pb-4">
        {lead}
        <h1 className="text-h1">{title}</h1>
        {children}
      </section>
      {(primaryLabel || footer || onBack) && (
        <footer className="bottom-actions sticky bottom-0 flex flex-col gap-2 border-t-2 border-border bg-bg px-4 pt-3">
          {footer}
          <div className="flex gap-2">
            {onBack && (
              <Button size="lg" variant="secondary" onClick={onBack} className="shrink-0 whitespace-nowrap px-5">
                戻る
              </Button>
            )}
            {primaryLabel && (
              <Button
                size="lg"
                block
                variant={primaryVariant}
                disabled={primaryDisabled}
                onClick={onPrimary}
              >
                {primaryLabel}
              </Button>
            )}
          </div>
        </footer>
      )}
      <BottomSheet open={leaving} onClose={() => setLeaving(false)} title="やめると入力は消えます">
        <div className="flex flex-col gap-2 pb-2">
          <Button size="lg" block onClick={() => setLeaving(false)}>
            続ける
          </Button>
          <Button size="lg" block variant="secondary" onClick={onClose}>
            やめる
          </Button>
        </div>
      </BottomSheet>
    </main>
  );
}
