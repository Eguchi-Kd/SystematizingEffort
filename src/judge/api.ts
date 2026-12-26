// bridge との通信(JUDGE_SPEC 6.2, 8.5)。自分のPCで動く bridge とだけ通信する。
// 画面と同じ場所(bridge から開いた時)を先に確かめ、なければ設定した PC のアドレス(Tailscale 経由)を使う
import { z } from "zod";
import type { JudgeConfig } from "../domain/types";

/** 画面と同じ接続元の API(公開版の GitHub Pages では HTML が返る) */
const SAME_ORIGIN_API = "/api";
/** 今使っている API の場所。findBridge が決める */
let apiBase = SAME_ORIGIN_API;
/**
 * 画面と同じ場所が bridge でないと分かった(HTML などが返った)。GitHub Pages で開いている時は、
 * 以後は同じ場所を確かめない。つながらなかっただけの時は立てない(PCが後から動き出した時のため)
 */
let sameOriginIsNotBridge = false;

export function currentApiBase(): string {
  return apiBase;
}
export function resetApiBaseForTest(): void {
  apiBase = SAME_ORIGIN_API;
  sameOriginIsNotBridge = false;
}

export type FetchFn = typeof fetch;

const healthSchema = z.object({
  service: z.literal("effort-system-bridge"),
  ollama: z.enum(["ok", "unreachable", "error"]),
  model: z.string(),
  modelAvailable: z.boolean(),
});
export type BridgeHealth = z.infer<typeof healthSchema>;

/**
 * bridge があるかを確かめる。中身の形まで確認する(公開版には bridge がなく、代わりに HTML が返るため)。
 * bridge がなければ undefined
 */
export async function fetchHealth(
  fetchFn: FetchFn = fetch,
  base: string = SAME_ORIGIN_API,
): Promise<BridgeHealth | undefined> {
  const probe = await probeHealth(fetchFn, base);
  return probe.kind === "bridge" ? probe.health : undefined;
}

type Probe =
  | { kind: "bridge"; health: BridgeHealth }
  /** 応答はあったが bridge ではない(GitHub Pages の HTML など) */
  | { kind: "other" }
  | { kind: "unreachable" };

async function probeHealth(fetchFn: FetchFn, base: string): Promise<Probe> {
  let res: Response;
  try {
    res = await fetchFn(`${base}/health`, { cache: "no-store" });
  } catch {
    return { kind: "unreachable" };
  }
  const parsed = healthSchema.safeParse(await res.json().catch(() => undefined));
  return res.ok && parsed.success
    ? { kind: "bridge", health: parsed.data }
    : { kind: "other" };
}

/**
 * 使える bridge を探し、以後の送り先を決める。画面と同じ場所を先に確かめ、
 * なければ remoteUrl(設定した PC のアドレス)を確かめる。どちらもなければ undefined
 */
export async function findBridge(
  fetchFn: FetchFn = fetch,
  remoteUrl?: string,
): Promise<BridgeHealth | undefined> {
  if (!sameOriginIsNotBridge) {
    const same = await probeHealth(fetchFn, SAME_ORIGIN_API);
    if (same.kind === "bridge") {
      apiBase = SAME_ORIGIN_API;
      return same.health;
    }
    if (same.kind === "other") sameOriginIsNotBridge = true;
  }
  if (!remoteUrl) {
    apiBase = SAME_ORIGIN_API;
    return undefined;
  }
  // つながらない時も送り先は PC のままにする(提出は送信失敗として残り、後で送り直せる)
  apiBase = `${remoteUrl}/api`;
  return fetchHealth(fetchFn, apiBase);
}

const serverVerdict = z.enum(["clear", "not_clear", "unsure", "invalid"]);
const serverJobSchema = z.object({
  id: z.string(),
  status: z.enum(["queued", "running", "done", "error"]),
  result: z
    .object({
      verdict: z.enum(["clear", "not_clear", "undecided"]),
      reason: z.string(),
      reflection: z.string(),
      votes: z.array(z.object({ verdict: serverVerdict })),
    })
    .optional(),
  errorCode: z.string().optional(),
});
export type ServerJob = z.infer<typeof serverJobSchema>;

export type GetResult =
  | { kind: "found"; job: ServerJob }
  | { kind: "not_found" }
  | { kind: "unreachable" };

export async function getJudgement(
  id: string,
  fetchFn: FetchFn = fetch,
): Promise<GetResult> {
  let res: Response;
  try {
    res = await fetchFn(`${apiBase}/judgements/${encodeURIComponent(id)}`, {
      cache: "no-store",
    });
  } catch {
    return { kind: "unreachable" };
  }
  if (res.status === 404) {
    // bridge の 404 か(JSON の not_found)を確かめる。HTML なら bridge がない
    const body: unknown = await res.json().catch(() => undefined);
    const isBridge =
      typeof body === "object" &&
      body !== null &&
      "error" in body &&
      body.error === "not_found";
    return isBridge ? { kind: "not_found" } : { kind: "unreachable" };
  }
  if (!res.ok) return { kind: "unreachable" };
  const parsed = serverJobSchema.safeParse(
    await res.json().catch(() => undefined),
  );
  return parsed.success
    ? { kind: "found", job: parsed.data }
    : { kind: "unreachable" };
}

/**
 * 結果を受け取ったことを bridge に伝え、PC に残る結果を消してもらう。
 * 失敗しても困らない(PC の分は30日で消える)ので、結果を返すだけで例外は投げない
 */
export async function acknowledgeJudgement(
  id: string,
  fetchFn: FetchFn = fetch,
): Promise<boolean> {
  try {
    const res = await fetchFn(`${apiBase}/judgements/${encodeURIComponent(id)}`, {
      method: "DELETE",
      cache: "no-store",
    });
    return res.status === 204;
  } catch {
    return false;
  }
}

export type Evidence =
  { kind: "photo"; image: Blob } | { kind: "text"; text: string };

export type SubmitResult =
  | { kind: "accepted"; status: "queued" | "running" | "done" | "error" }
  | { kind: "rejected"; code: string }
  | { kind: "unreachable" };

const acceptedSchema = z.object({
  id: z.string(),
  status: z.enum(["queued", "running", "done", "error"]),
});
const rejectedSchema = z.object({ error: z.string() });

/** 提出する。同じ id で再送しても、bridge は新しく実行せず今の状態を返す */
export async function submitJudgement(
  id: string,
  config: JudgeConfig,
  evidence: Evidence,
  fetchFn: FetchFn = fetch,
): Promise<SubmitResult> {
  const form = new FormData();
  form.append(
    "meta",
    JSON.stringify({
      id,
      config,
      ...(evidence.kind === "text" ? { text: evidence.text } : {}),
    }),
  );
  if (evidence.kind === "photo")
    form.append("image", evidence.image, "photo.jpg");

  let res: Response;
  try {
    res = await fetchFn(`${apiBase}/judgements`, { method: "POST", body: form });
  } catch {
    return { kind: "unreachable" };
  }
  const body: unknown = await res.json().catch(() => undefined);
  if (res.status === 200 || res.status === 202) {
    const parsed = acceptedSchema.safeParse(body);
    return parsed.success
      ? { kind: "accepted", status: parsed.data.status }
      : { kind: "unreachable" };
  }
  const rejected = rejectedSchema.safeParse(body);
  if (res.status >= 400 && res.status < 500 && rejected.success)
    return { kind: "rejected", code: rejected.data.error };
  return { kind: "unreachable" };
}
