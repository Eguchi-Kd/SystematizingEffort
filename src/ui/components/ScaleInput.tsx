import { useEffect, useRef } from "react";

interface ScaleInputProps {
  label: string;
  value: number | null;
  onChange: (value: number) => void;
  /** 両端の言葉 */
  low?: string;
  high?: string;
  /** 選んだ少し後に次へ進む(1画面1問の時) */
  onAutoAdvance?: () => void;
}

const AUTO_ADVANCE_MS = 250;

/** 1〜5 の5段階。選んだものは面と枠で示す */
export default function ScaleInput({
  label,
  value,
  onChange,
  low = "当てはまらない",
  high = "当てはまる",
  onAutoAdvance,
}: ScaleInputProps) {
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  return (
    <div>
      <div role="radiogroup" aria-label={label} className="flex justify-between gap-2">
        {[1, 2, 3, 4, 5].map((n) => (
          <button
            key={n}
            type="button"
            role="radio"
            aria-checked={value === n}
            aria-label={String(n)}
            onClick={() => {
              onChange(n);
              if (onAutoAdvance) {
                clearTimeout(timer.current);
                timer.current = setTimeout(onAutoAdvance, AUTO_ADVANCE_MS);
              }
            }}
            className={`flex aspect-square min-h-12 flex-1 items-center justify-center rounded-2xl border-2 border-b-4 text-h2 ${
              value === n ? "border-primary-edge bg-primary text-white" : "border-border bg-surface"
            }`}
          >
            {n}
          </button>
        ))}
      </div>
      <div className="mt-2 flex justify-between text-caption text-text-2">
        <span>{low}</span>
        <span>{high}</span>
      </div>
    </div>
  );
}
