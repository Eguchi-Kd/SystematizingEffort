// GET /api/health の中身(JUDGE_SPEC 6.2)。Ollama への接続と、モデルの有無
export const SERVICE_NAME = "effort-system-bridge";
const HEALTH_TIMEOUT_MS = 5_000;

export interface Health {
  /** Web 側が、bridge の応答か(GitHub Pages の HTML でないか)を見分けるための印 */
  service: typeof SERVICE_NAME;
  ollama: "ok" | "unreachable" | "error";
  model: string;
  modelAvailable: boolean;
}

export type HealthCheck = () => Promise<Health>;

function hasModel(body: unknown, model: string): boolean {
  if (typeof body !== "object" || body === null || !("models" in body) || !Array.isArray(body.models)) return false;
  return body.models.some(
    (m: unknown) =>
      typeof m === "object" && m !== null && "name" in m && (m.name === model || m.name === `${model}:latest`),
  );
}

export function createHealthCheck(ollamaBaseUrl: string, model: string): HealthCheck {
  const endpoint = new URL("/api/tags", ollamaBaseUrl).toString();
  return async () => {
    try {
      const res = await fetch(endpoint, { redirect: "error", signal: AbortSignal.timeout(HEALTH_TIMEOUT_MS) });
      if (res.status !== 200) {
        await res.body?.cancel().catch(() => undefined);
        return { service: SERVICE_NAME, ollama: "error", model, modelAvailable: false };
      }
      const body: unknown = await res.json().catch(() => undefined);
      return { service: SERVICE_NAME, ollama: "ok", model, modelAvailable: hasModel(body, model) };
    } catch {
      return { service: SERVICE_NAME, ollama: "unreachable", model, modelAvailable: false };
    }
  };
}
