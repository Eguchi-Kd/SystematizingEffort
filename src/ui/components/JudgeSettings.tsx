// 習慣の作成画面と編集画面の AI審判の設定(JUDGE_SPEC 8.1)。初期値はオフ
import { countChars } from "../../domain/exportSchema";
import {
  DEFAULT_JUDGE_CONFIG,
  TEMPERATURE_ZERO_NOTE,
} from "../../judge/config";
import type { JudgeConfig } from "../../domain/types";
import FieldLabel from "./FieldLabel";

const inputClass =
  "field";
const labelClass =
  "mb-1 block text-label";

export default function JudgeSettings({
  value,
  onChange,
  errors = {},
}: {
  value: JudgeConfig | undefined;
  onChange: (next: JudgeConfig | undefined) => void;
  /** 直してほしいこと。見出しの隣に赤い字で出す(保存などを押した後だけ渡す) */
  errors?: { criterion?: string; selfImage?: string };
}) {
  const enabled = value?.enabled === true;
  const config = value ?? { ...DEFAULT_JUDGE_CONFIG, enabled: false };
  const set = (patch: Partial<JudgeConfig>) =>
    onChange({ ...config, ...patch });

  const setTemperature = (t: number) => {
    const temperature = Math.min(1.5, Math.max(0, Math.round(t * 10) / 10));
    set(temperature === 0 ? { temperature, votes: 1 } : { temperature });
  };

  return (
    <div
      className="border-t-2 border-border pt-4"
      data-testid="judge-settings"
    >
      <label className="flex items-center justify-between">
        <span className="text-label">
          AIに確認してもらう
        </span>
        <input
          type="checkbox"
          role="switch"
          checked={enabled}
          onChange={(e) =>
            onChange(
              e.target.checked
                ? { ...(value ?? DEFAULT_JUDGE_CONFIG), enabled: true }
                : value && { ...value, enabled: false },
            )
          }
          aria-label="AIに確認してもらう"
          className="h-5 w-5"
        />
      </label>

      {enabled && (
        <div className="mt-3 space-y-4">
          <fieldset>
            <legend className={labelClass}>証拠の種類</legend>
            <div className="flex gap-4 text-sm">
              <label className="flex items-center gap-1">
                <input
                  type="radio"
                  name="judge-evidence"
                  checked={config.evidence === "photo"}
                  onChange={() => set({ evidence: "photo" })}
                />
                写真
              </label>
              <label className="flex items-center gap-1">
                <input
                  type="radio"
                  name="judge-evidence"
                  checked={config.evidence === "text"}
                  onChange={() => set({ evidence: "text" })}
                />
                一行説明
              </label>
            </div>
          </fieldset>

          <div>
            <FieldLabel htmlFor="judge-criterion" error={errors.criterion}>
              クリア条件
            </FieldLabel>
            <textarea
              id="judge-criterion"
              value={config.criterion}
              onChange={(e) => set({ criterion: e.target.value })}
              rows={2}
              className={inputClass}
            />
            <p className="mt-1 text-caption text-text-2">
              良い例「床に物が落ちていない」、悪い例「部屋がきれい」
            </p>
            <p className="text-right text-caption text-text-2">
              {countChars(config.criterion)}/200
            </p>
          </div>

          <div>
            <FieldLabel htmlFor="judge-self-image" error={errors.selfImage}>
              なりたい自分
            </FieldLabel>
            <input
              id="judge-self-image"
              type="text"
              value={config.selfImage}
              onChange={(e) => set({ selfImage: e.target.value })}
              placeholder="例: 部屋をすぐ使える状態に保てる人"
              className={inputClass}
            />
            <p className="text-right text-caption text-text-2">
              {countChars(config.selfImage)}/100
            </p>
          </div>

          <details>
            <summary className="cursor-pointer text-sm text-text-2">
              詳細設定
            </summary>
            <div className="mt-2 space-y-3">
              <div>
                <label className={labelClass} htmlFor="judge-temperature">
                  温度(0〜1.5)
                </label>
                <input
                  id="judge-temperature"
                  type="number"
                  min={0}
                  max={1.5}
                  step={0.1}
                  value={config.temperature}
                  onChange={(e) => setTemperature(Number(e.target.value) || 0)}
                  className={inputClass}
                />
              </div>
              <div>
                <label className={labelClass} htmlFor="judge-votes">
                  確認する回数
                </label>
                <select
                  id="judge-votes"
                  value={config.votes}
                  disabled={config.temperature === 0}
                  onChange={(e) =>
                    set({
                      votes:
                        Number(e.target.value) === 5
                          ? 5
                          : Number(e.target.value) === 1
                            ? 1
                            : 3,
                    })
                  }
                  className={inputClass}
                >
                  <option value={1}>1回</option>
                  <option value={3}>3回</option>
                  <option value={5}>5回</option>
                </select>
                {config.temperature === 0 && (
                  <p className="mt-1 text-caption text-text-2">
                    {TEMPERATURE_ZERO_NOTE}
                  </p>
                )}
              </div>
            </div>
          </details>
        </div>
      )}
    </div>
  );
}
