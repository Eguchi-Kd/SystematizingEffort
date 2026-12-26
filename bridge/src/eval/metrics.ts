// 判定精度の計測の集計(JUDGE_SPEC 10章)。通信もファイル操作もしない純粋な関数
export type Truth = "clear" | "not_clear";

export interface Sample {
  setting: string;
  condition: string;
  photo: string;
  truth: Truth;
  repeat: number;
  /** runJudge の結果。失敗した時は error */
  verdict: "clear" | "not_clear" | "undecided" | "error";
  errorCode?: string;
  elapsedMs: number;
}

export interface SettingMetrics {
  setting: string;
  total: number;
  photos: number;
  /** 正解が not_clear のうち、clear と判定した割合 */
  falseClearRate: number;
  /** 正解が clear のうち、not_clear と判定した割合 */
  falseNotClearRate: number;
  /** 判断できなかった(undecided)割合 */
  undecidedRate: number;
  /** 判定そのものが失敗した割合 */
  errorRate: number;
  /** 正解と同じ判定の割合。undecided と error は不正解に数える */
  accuracy: number;
  /** 同じ写真を複数回測って、結果が変わった写真の割合(2回以上測った写真だけ) */
  unstableRate: number;
  medianMs: number;
  maxMs: number;
}

/** 10章の採用の基準 */
export const MAX_FALSE_CLEAR_RATE = 0.1;
export const MIN_ACCURACY = 0.8;
export const MAX_MEDIAN_MS = 5 * 60 * 1000;

const ratio = (n: number, d: number) => (d === 0 ? 0 : n / d);

function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? (sorted[mid] ?? 0) : ((sorted[mid - 1] ?? 0) + (sorted[mid] ?? 0)) / 2;
}

/** 1つの設定の標本から値を出す */
export function computeMetrics(samples: Sample[]): SettingMetrics {
  const truthClear = samples.filter((x) => x.truth === "clear");
  const truthNot = samples.filter((x) => x.truth === "not_clear");
  const byPhoto = new Map<string, Set<string>>();
  const countByPhoto = new Map<string, number>();
  for (const x of samples) {
    const key = `${x.condition}/${x.photo}`;
    byPhoto.set(key, (byPhoto.get(key) ?? new Set()).add(x.verdict));
    countByPhoto.set(key, (countByPhoto.get(key) ?? 0) + 1);
  }
  const repeated = [...byPhoto.keys()].filter((k) => (countByPhoto.get(k) ?? 0) >= 2);
  const unstable = repeated.filter((k) => (byPhoto.get(k)?.size ?? 0) > 1);
  const times = samples.map((x) => x.elapsedMs);

  return {
    setting: samples[0]?.setting ?? "",
    total: samples.length,
    photos: byPhoto.size,
    falseClearRate: ratio(truthNot.filter((x) => x.verdict === "clear").length, truthNot.length),
    falseNotClearRate: ratio(truthClear.filter((x) => x.verdict === "not_clear").length, truthClear.length),
    undecidedRate: ratio(samples.filter((x) => x.verdict === "undecided").length, samples.length),
    errorRate: ratio(samples.filter((x) => x.verdict === "error").length, samples.length),
    accuracy: ratio(samples.filter((x) => x.verdict === x.truth).length, samples.length),
    unstableRate: ratio(unstable.length, repeated.length),
    medianMs: median(times),
    maxMs: times.length === 0 ? 0 : Math.max(...times),
  };
}

export interface Choice {
  chosen?: SettingMetrics;
  /** 基準を満たさなかった設定 */
  rejected: SettingMetrics[];
}

/**
 * 採用する設定を選ぶ。誤ってクリアにした割合が10%以下、全体の正解率が80%以上、中央値が5分以内のうち、
 * 正解率が一番高いもの。同じなら速い方。どれも満たさなければ選ばない
 */
export function chooseSetting(metrics: SettingMetrics[]): Choice {
  const ok = (m: SettingMetrics) =>
    m.falseClearRate <= MAX_FALSE_CLEAR_RATE && m.accuracy >= MIN_ACCURACY && m.medianMs <= MAX_MEDIAN_MS;
  const passing = metrics.filter(ok).sort((a, b) => b.accuracy - a.accuracy || a.medianMs - b.medianMs);
  return { ...(passing[0] ? { chosen: passing[0] } : {}), rejected: metrics.filter((m) => !ok(m)) };
}
