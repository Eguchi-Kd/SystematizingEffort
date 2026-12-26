interface ToggleProps {
  label: string;
  checked: boolean;
  onChange: () => void;
  description?: string;
}

/** オン・オフのスイッチ。状態は位置と「オン/オフ」の文字でも示す(色だけで伝えない) */
export default function Toggle({ label, checked, onChange, description }: ToggleProps) {
  return (
    <div className="flex min-h-12 items-center justify-between gap-3">
      <div>
        <span className="text-label">{label}</span>
        {description && <p className="text-caption text-text-2">{description}</p>}
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        onClick={onChange}
        className={`relative inline-flex h-8 w-14 shrink-0 items-center rounded-full border-2 border-b-4 transition-colors ${
          checked ? "border-primary-edge bg-primary" : "border-border bg-surface-2"
        }`}
      >
        <span className="sr-only">{checked ? "オン" : "オフ"}</span>
        <span
          aria-hidden="true"
          className={`inline-block size-5 rounded-full bg-white shadow transition-transform ${
            checked ? "translate-x-7" : "translate-x-1"
          }`}
        />
      </button>
    </div>
  );
}
