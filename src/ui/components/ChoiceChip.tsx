import type { ReactNode } from "react";

interface ChoiceChipProps {
  selected: boolean;
  onToggle: () => void;
  /** 複数選べるなら checkbox、1つだけなら radio として読み上げる */
  multiple?: boolean;
  children: ReactNode;
  disabled?: boolean;
  ariaLabel?: string;
}

/** 選択肢のチップ。選んだものは枠・面・チェックの印で示す */
export default function ChoiceChip({
  selected,
  onToggle,
  multiple = false,
  children,
  disabled,
  ariaLabel,
}: ChoiceChipProps) {
  return (
    <button
      type="button"
      role={multiple ? "checkbox" : "radio"}
      aria-checked={selected}
      aria-label={ariaLabel}
      disabled={disabled}
      onClick={onToggle}
      className={`inline-flex min-h-12 min-w-12 items-center justify-center gap-1 rounded-full border-2 border-b-4 px-4 text-label ${
        selected ? "border-primary bg-primary-tint text-text" : "border-border bg-surface text-text"
      } disabled:opacity-50`}
    >
      {selected && <span aria-hidden="true">✓</span>}
      {children}
    </button>
  );
}
