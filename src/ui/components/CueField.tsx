// きっかけの入力欄。「[名詞] [の後/の前] に」の形で入れる。
// 「起きたら」のような書き方だと説明文が「毎日の起きたらに、」になるため、文にはまる形だけを作る
import { useId } from "react";
import { CUE_SUFFIXES, type CueSuffix } from "../../domain/cue";

export default function CueField({
  base,
  suffix,
  onChange,
  hint,
}: {
  base: string;
  suffix: CueSuffix;
  onChange: (base: string, suffix: CueSuffix) => void;
  hint?: string;
}) {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className="mb-1 block text-label">
        きっかけ
      </label>
      <div className="flex items-center gap-2">
        <input
          id={id}
          className="field min-w-0 flex-1"
          value={base}
          onChange={(e) => onChange(e.target.value, suffix)}
          placeholder="例: 夕食"
          maxLength={40}
        />
        <select
          aria-label="きっかけの前か後か"
          className="field w-auto shrink-0"
          value={suffix}
          onChange={(e) => onChange(base, e.target.value as CueSuffix)}
        >
          {CUE_SUFFIXES.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
          {/* 以前の版で自由に書いたきっかけだけ、そのまま残せるようにする */}
          {suffix === "" && <option value="">(そのまま)</option>}
        </select>
        <span className="shrink-0 text-label text-text-2" aria-hidden="true">
          に
        </span>
      </div>
      {hint && <p className="mt-1 text-caption text-text-2">{hint}</p>}
    </div>
  );
}
