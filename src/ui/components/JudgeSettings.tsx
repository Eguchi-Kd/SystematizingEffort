// 習慣の作成画面と編集画面の AI審判の設定(JUDGE_SPEC 8.1)。初期値はオフ
import { countChars } from "../../domain/exportSchema";
import {
  DEFAULT_JUDGE_CONFIG,
  TEMPERATURE_ZERO_NOTE,
} from "../../judge/config";
import type { JudgeConfig } from "../../domain/types";

const inputClass =
  "w-full rounded-lg border border-gray-300 px-3 py-2 dark:border-gray-600 dark:bg-gray-700 dark:text-gray-100";
const labelClass =
  "mb-1 block text-sm font-medium text-gray-700 dark:text-gray-300";

export default function JudgeSettings({
  value,
  onChange,
}: {
  value: JudgeConfig | undefined;
  onChange: (next: JudgeConfig | undefined) => void;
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
      className="border-t border-gray-200 pt-4 dark:border-gray-700"
      data-testid="judge-settings"
    >
      <label className="flex items-center justify-between">
        <span className="text-sm font-medium text-gray-700 dark:text-gray-300">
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
            <div className="flex gap-4 text-sm text-gray-700 dark:text-gray-300">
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
            <label className={labelClass} htmlFor="judge-criterion">
              クリア条件
            </label>
            <textarea
              id="judge-criterion"
              value={config.criterion}
              onChange={(e) => set({ criterion: e.target.value })}
              rows={2}
              className={inputClass}
            />
            <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
              見て確かめられる形で書きます。良い例「床に物が落ちていない」、悪い例「部屋がきれい」
            </p>
            <p className="text-right text-xs text-gray-500">
              {countChars(config.criterion)}/200
            </p>
          </div>

          <div>
            <label className={labelClass} htmlFor="judge-self-image">
              なりたい自分
            </label>
            <input
              id="judge-self-image"
              type="text"
              value={config.selfImage}
              onChange={(e) => set({ selfImage: e.target.value })}
              className={inputClass}
            />
            <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
              例「部屋をすぐ使える状態に保てる人」
            </p>
            <p className="text-right text-xs text-gray-500">
              {countChars(config.selfImage)}/100
            </p>
          </div>

          <details>
            <summary className="cursor-pointer text-sm text-gray-600 dark:text-gray-400">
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
                  <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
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
