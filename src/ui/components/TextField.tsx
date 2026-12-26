import { useId, type InputHTMLAttributes } from "react";

interface TextFieldProps extends InputHTMLAttributes<HTMLInputElement> {
  label: string;
  hint?: string;
  /**
   * 入力欄の右に固定で出す言葉(「で」「を」など)。
   * 入力した言葉が説明文のどこにはまるかを見せ、文の形に合う書き方を促す
   */
  suffix?: string;
}

/** ラベル付きの入力欄。ラベルと入力欄を id で結ぶ */
export default function TextField({ label, hint, suffix, className = "", ...rest }: TextFieldProps) {
  const id = useId();
  return (
    <div className={className}>
      <label htmlFor={id} className="mb-1 block text-label">
        {label}
      </label>
      {suffix ? (
        <div className="flex items-center gap-2">
          <input id={id} className="field min-w-0 flex-1" {...rest} />
          <span className="shrink-0 text-label text-text-2" aria-hidden="true">
            {suffix}
          </span>
        </div>
      ) : (
        <input id={id} className="field" {...rest} />
      )}
      {hint && <p className="mt-1 text-caption text-text-2">{hint}</p>}
    </div>
  );
}
