// Ollama との通信(JUDGE_SPEC 5.1)。Node 標準の fetch を使い、Ollama 用のライブラリは入れない
import { type ChatRequest, JudgeError, type OllamaClient } from "./types.js";

/** 1回の呼び出しの制限時間 */
export const DEFAULT_TIMEOUT_MS = 120_000;

export interface OllamaClientOptions {
  /** 例: http://127.0.0.1:11434。127.0.0.1 か localhost だけにする確認は server の設定読み込みで行う(6.2) */
  baseUrl: string;
  timeoutMs?: number;
}

function isTimeout(error: unknown): boolean {
  return error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError");
}

function isRedirect(error: unknown): boolean {
  return (
    error instanceof Error &&
    error.cause instanceof Error &&
    /redirect/i.test(error.cause.message)
  );
}

/** fetch や本文の読み込みで起きた例外を JudgeError に直す。内容(写真や文)はメッセージに入れない */
function toJudgeError(error: unknown): JudgeError {
  if (error instanceof JudgeError) return error;
  if (isTimeout(error)) return new JudgeError("timeout", "Ollama の応答が制限時間内に届きませんでした", { cause: error });
  if (isRedirect(error)) return new JudgeError("ollama_http_error", "Ollama がリダイレクトを返しました", { cause: error });
  return new JudgeError("ollama_unreachable", "Ollama に接続できませんでした", { cause: error });
}

export function createOllamaClient(options: OllamaClientOptions): OllamaClient {
  const endpoint = new URL("/api/chat", options.baseUrl).toString();
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;

  return {
    async chat(request: ChatRequest): Promise<unknown> {
      // 制限時間は本文を読み終えるまでを含める
      const signal = AbortSignal.timeout(timeoutMs);
      let text: string;
      try {
        const response = await fetch(endpoint, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(request),
          redirect: "error", // リダイレクトには従わない
          signal,
        });
        if (response.status !== 200) {
          // 本文は読み捨てて接続を返す
          await response.body?.cancel().catch(() => undefined);
          throw new JudgeError("ollama_http_error", `Ollama が HTTP ${response.status} を返しました`);
        }
        text = await response.text();
      } catch (error) {
        throw toJudgeError(error);
      }
      try {
        return JSON.parse(text) as unknown;
      } catch (cause) {
        throw new JudgeError("ollama_http_error", "Ollama の応答が JSON ではありません", { cause });
      }
    },
  };
}
