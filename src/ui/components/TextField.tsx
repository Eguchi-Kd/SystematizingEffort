import { useId, type InputHTMLAttributes } from "react";
import FieldLabel from "./FieldLabel";

interface TextFieldProps extends InputHTMLAttributes<HTMLInputElement> {
  label: string;
  /** 直してほしいこと。見出しの隣に赤い字で出す */
  error?: string;
  /**
   * 入力欄の右に固定で出す言葉(「で」「を」など)。
   * 入力した言葉が説明文のどこにはまるかを見せ、文の形に合う書き方を促す
   */
  suffix?: string;
}

/** ラベル付きの入力欄。ラベルと入力欄を id で結ぶ。書き方は説明せず、例(placeholder)だけを見せる */
export default function TextField({ label, error, suffix, className = "", ...rest }: TextFieldProps) {
  const id = useId();
  return (
    <div className={className}>
      <FieldLabel htmlFor={id} error={error}>
        {label}
      </FieldLabel>
      {suffix ? (
        <div className="flex items-center gap-2">
          <input id={id} className="field min-w-0 flex-1" aria-invalid={error ? true : undefined} {...rest} />
          <span className="shrink-0 text-label text-text-2" aria-hidden="true">
            {suffix}
          </span>
        </div>
      ) : (
        <input id={id} className="field" aria-invalid={error ? true : undefined} {...rest} />
      )}
    </div>
  );
}
