// bridge との通信(JUDGE_SPEC 6.2, 8.5)。自分のPCで動く bridge とだけ通信する
import { z } from "zod";
import type { JudgeConfig } from "../domain/types";

/** bridge の API。画面と同じ接続元に置かれている(公開版の GitHub Pages では HTML が返る) */
const API = "/api";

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
): Promise<BridgeHealth | undefined> {
  try {
    const res = await fetchFn(`${API}/health`, { cache: "no-store" });
    if (!res.ok) return undefined;
    const parsed = healthSchema.safeParse(await res.json());
    return parsed.success ? parsed.data : undefined;
  } catch {
    return undefined;
  }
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
    res = await fetchFn(`${API}/judgements/${encodeURIComponent(id)}`, {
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
    res = await fetchFn(`${API}/judgements`, { method: "POST", body: form });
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
