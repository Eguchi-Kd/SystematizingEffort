// 習慣ごとの AI審判の設定(JUDGE_SPEC 3.1, 8.1)
import { judgeConfigSchema } from "../domain/exportSchema";
import type { JudgeConfig } from "../domain/types";

export const DEFAULT_JUDGE_CONFIG: JudgeConfig = {
  enabled: true,
  evidence: "photo",
  criterion: "",
  selfImage: "",
  temperature: 0.7,
  votes: 3,
};

export const TEMPERATURE_ZERO_NOTE =
  "温度が0の時は同じ答えが繰り返されるだけなので、回数は1回に固定します";

/** 保存してよい設定か。オンの時だけ条件と自分像を必須にする */
export function judgeConfigValid(config: JudgeConfig | undefined): boolean {
  if (!config || !config.enabled) return true;
  return judgeConfigSchema.safeParse(config).success;
}

/**
 * 保存する値に直す。前後の空白を除く。
 * オフで中身が足りない設定は残さない(書き出したファイルを読み込めなくなるため)
 */
export function judgeConfigForSave(
  config: JudgeConfig | undefined,
): JudgeConfig | undefined {
  if (!config) return undefined;
  const trimmed = {
    ...config,
    criterion: config.criterion.trim(),
    selfImage: config.selfImage.trim(),
  };
  return judgeConfigSchema.safeParse(trimmed).success ? trimmed : undefined;
}
