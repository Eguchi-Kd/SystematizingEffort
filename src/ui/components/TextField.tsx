import { useId, type InputHTMLAttributes } from "react";

interface TextFieldProps extends InputHTMLAttributes<HTMLInputElement> {
  label: string;
  hint?: string;
}

/** ラベル付きの入力欄。ラベルと入力欄を id で結ぶ */
export default function TextField({ label, hint, className = "", ...rest }: TextFieldProps) {
  const id = useId();
  return (
    <div className={className}>
      <label htmlFor={id} className="mb-1 block text-label">
        {label}
      </label>
      <input id={id} className="field" {...rest} />
      {hint && <p className="mt-1 text-caption text-text-2">{hint}</p>}
    </div>
  );
}
