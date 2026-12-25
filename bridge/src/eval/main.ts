// 判定精度の計測(JUDGE_SPEC 10章)。bridge の runJudge を直接使う。
// 写真の置き場所: eval/dataset/<条件の名前>/condition.json と clear/、not_clear/ の中の JPEG・PNG
// 結果は eval/results/ に1件ずつ追記する(途中で止めても、もう一度動かすと続きから測る)
import { appendFile, mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { createOllamaClient } from "../judge/ollama.js";
import { runJudge } from "../judge/runJudge.js";
import { JudgeError } from "../judge/types.js";
import { loadConfig } from "../server/config.js";
import { chooseSetting, computeMetrics, type Sample, type SettingMetrics, type Truth } from "./metrics.js";

/** 10章で比べる設定。思考モードはすべてオン */
export const SETTINGS = [
  { name: "t0-v1", temperature: 0, votes: 1 },
  { name: "t0.3-v3", temperature: 0.3, votes: 3 },
  { name: "t0.7-v3", temperature: 0.7, votes: 3 },
] as const;

/** 同じ写真を測る回数(結果が変わった割合を出すため) */
const DEFAULT_REPEATS = 3;
const IMAGE_EXT = /\.(jpe?g|png)$/i;

const conditionSchema = z.object({
  criterion: z.string().trim().min(1).max(200),
  selfImage: z.string().trim().min(1).max(100).default("計測用"),
});

interface Photo {
  condition: string;
  criterion: string;
  selfImage: string;
  truth: Truth;
  file: string;
  name: string;
}

/** JPEG・PNG の先頭から縦横の大きさを読む。読めなければ undefined */
export function imageSize(bytes: Uint8Array): { width: number; height: number } | undefined {
  if (bytes.length >= 24 && bytes[0] === 0x89 && bytes[1] === 0x50) {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    return { width: view.getUint32(16), height: view.getUint32(20) };
  }
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8) return undefined;
  let i = 2;
  while (i + 9 < bytes.length) {
    if (bytes[i] !== 0xff) return undefined;
    const marker = bytes[i + 1] ?? 0;
    const len = ((bytes[i + 2] ?? 0) << 8) | (bytes[i + 3] ?? 0);
    // SOF0〜SOF15(DHT・JPG・DAC を除く)に大きさが入っている
    if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
      return { height: ((bytes[i + 5] ?? 0) << 8) | (bytes[i + 6] ?? 0), width: ((bytes[i + 7] ?? 0) << 8) | (bytes[i + 8] ?? 0) };
    }
    i += 2 + len;
  }
  return undefined;
}

async function listPhotos(datasetDir: string): Promise<Photo[]> {
  const photos: Photo[] = [];
  for (const condition of (await readdir(datasetDir, { withFileTypes: true })).filter((d) => d.isDirectory())) {
    const dir = path.join(datasetDir, condition.name);
    let cond: z.infer<typeof conditionSchema>;
    try {
      cond = conditionSchema.parse(JSON.parse(await readFile(path.join(dir, "condition.json"), "utf8")));
    } catch {
      console.warn(`[eval] ${condition.name}: condition.json がないか、中身が正しくないので飛ばします`);
      continue;
    }
    for (const truth of ["clear", "not_clear"] as const) {
      const files = await readdir(path.join(dir, truth)).catch(() => [] as string[]);
      for (const name of files.filter((f) => IMAGE_EXT.test(f)).sort()) {
        photos.push({ condition: condition.name, ...cond, truth, file: path.join(dir, truth, name), name: `${truth}/${name}` });
      }
    }
  }
  return photos;
}

const sampleKey = (x: Pick<Sample, "setting" | "condition" | "photo" | "repeat">) =>
  `${x.setting}|${x.condition}|${x.photo}|${x.repeat}`;

async function loadSamples(file: string): Promise<Sample[]> {
  const text = await readFile(file, "utf8").catch(() => "");
  return text
    .split("\n")
    .filter((l) => l.trim() !== "")
    .map((l) => JSON.parse(l) as Sample);
}

function pct(n: number): string {
  return `${(n * 100).toFixed(0)}%`;
}

function summaryMarkdown(metrics: SettingMetrics[]): string {
  const choice = chooseSetting(metrics);
  const rows = metrics.map(
    (m) =>
      `| ${m.setting} | ${m.total} | ${pct(m.accuracy)} | ${pct(m.falseClearRate)} | ${pct(m.falseNotClearRate)} | ${pct(m.undecidedRate)} | ${pct(m.errorRate)} | ${pct(m.unstableRate)} | ${(m.medianMs / 1000).toFixed(1)}秒 | ${(m.maxMs / 1000).toFixed(1)}秒 |`,
  );
  return [
    "| 設定 | 件数 | 正解率 | 誤ってクリア | 誤って未達成 | 判断できない | 失敗 | 結果が変わった | 中央値 | 最大 |",
    "|---|---|---|---|---|---|---|---|---|---|",
    ...rows,
    "",
    choice.chosen
      ? `採用の基準を満たす中で一番よい設定: **${choice.chosen.setting}**`
      : "採用の基準を満たす設定はありません。先にクリア条件の文を見直してください",
    "",
    "10枚では1枚の間違いで10ポイント動くので、結果は目安です。温度0・1票と差がなければ、1票を採用します(10章)。",
  ].join("\n");
}

export async function main(args: string[]): Promise<void> {
  const repoDir = path.resolve(process.argv[1] ? path.dirname(process.argv[1]) : ".", "..");
  const evalDir = path.join(repoDir, "eval");
  const datasetDir = path.join(evalDir, "dataset");
  const resultsDir = path.join(evalDir, "results");
  const repeats = Number(args.find((a) => a.startsWith("--repeats="))?.split("=")[1] ?? DEFAULT_REPEATS);
  const only = args.find((a) => a.startsWith("--settings="))?.split("=")[1]?.split(",");
  const settings = SETTINGS.filter((s) => !only || only.includes(s.name));

  const config = loadConfig(path.join(repoDir, "bridge"));
  const client = createOllamaClient({ baseUrl: config.ollamaBaseUrl });
  const photos = await listPhotos(datasetDir).catch(() => [] as Photo[]);
  if (photos.length === 0) {
    console.error(`[eval] 写真がありません: ${datasetDir}/<条件>/condition.json と clear/、not_clear/ を用意してください`);
    process.exitCode = 1;
    return;
  }
  for (const p of photos) {
    const size = imageSize(new Uint8Array(await readFile(p.file)));
    if (size && Math.max(size.width, size.height) > 1024) {
      console.warn(`[eval] ${p.condition}/${p.name} は ${size.width}×${size.height}。アプリは長い辺を1024pxに縮めて送るので、条件が本番と違います`);
    }
  }

  await mkdir(resultsDir, { recursive: true });
  const samplesFile = path.join(resultsDir, "samples.jsonl");
  const done = new Set((await loadSamples(samplesFile)).map(sampleKey));
  const total = settings.length * photos.length * repeats;
  let count = 0;

  for (const setting of settings) {
    for (let repeat = 1; repeat <= repeats; repeat++) {
      for (const p of photos) {
        count++;
        const base = { setting: setting.name, condition: p.condition, photo: p.name, truth: p.truth, repeat };
        if (done.has(sampleKey(base))) continue;
        const started = performance.now();
        let sample: Sample;
        try {
          const out = await runJudge(
            {
              evidence: { kind: "photo", image: new Uint8Array(await readFile(p.file)) },
              criterion: p.criterion,
              selfImage: p.selfImage,
              temperature: setting.temperature,
              votes: setting.votes,
            },
            client,
            { model: config.model },
          );
          sample = { ...base, verdict: out.verdict, elapsedMs: out.elapsedMs };
        } catch (error) {
          const errorCode = error instanceof JudgeError ? error.code : "internal";
          sample = { ...base, verdict: "error", errorCode, elapsedMs: Math.round(performance.now() - started) };
        }
        await appendFile(samplesFile, JSON.stringify(sample) + "\n");
        const mark = sample.verdict === sample.truth ? "○" : "×";
        console.log(`[eval] ${count}/${total} ${setting.name} #${repeat} ${p.condition}/${p.name} 正解 ${p.truth} → ${sample.verdict} ${mark} ${(sample.elapsedMs / 1000).toFixed(1)}秒`);
      }
    }
  }

  const all = (await loadSamples(samplesFile)).filter((x) => settings.some((s) => s.name === x.setting));
  const metrics = settings.map((s) => computeMetrics(all.filter((x) => x.setting === s.name)));
  const md = summaryMarkdown(metrics);
  await writeFile(path.join(resultsDir, "summary.json"), JSON.stringify({ metrics, choice: chooseSetting(metrics) }, null, 2));
  await writeFile(path.join(resultsDir, "summary.md"), md + "\n");
  console.log("\n" + md);
}
