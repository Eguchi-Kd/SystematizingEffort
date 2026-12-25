// AI審判の型と入力の確認(JUDGE_SPEC 3.3, 3.4)
import { z } from "zod";

export type Evidence =
  | { kind: "photo"; image: Uint8Array }
  | { kind: "text"; text: string };

export interface JudgeInput {
  evidence: Evidence;
  criterion: string;
  selfImage: string;
  temperature: number;
  votes: 1 | 3 | 5;
}

export type Verdict = "clear" | "not_clear" | "unsure" | "invalid";
export type FinalVerdict = "clear" | "not_clear" | "undecided";
export type TallyResult = FinalVerdict | "continue";

export interface Vote {
  verdict: Verdict;
  observation: string; // invalid の時は空文字
  reason: string; // invalid の時は空文字
  elapsedMs: number;
}

export interface JudgeOutput {
  verdict: FinalVerdict;
  reason: string;
  reflection: string; // 取得できなければ空文字
  votes: Vote[];
  elapsedMs: number;
}

export const judgeErrorCodes = [
  "invalid_input",
  "image_unreadable",
  "ollama_unreachable",
  "ollama_http_error",
  "timeout",
  "model_output_invalid",
  "internal",
] as const;
export type JudgeErrorCode = (typeof judgeErrorCodes)[number];

export class JudgeError extends Error {
  readonly code: JudgeErrorCode;

  constructor(code: JudgeErrorCode, message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = "JudgeError";
    this.code = code;
  }
}

/** Ollama の /api/chat に送るリクエスト(4.1, 4.4) */
export interface ChatMessage {
  role: "system" | "user";
  content: string;
  images?: string[];
}

export interface ChatRequest {
  model: string;
  stream: false;
  think: true;
  keep_alive: string;
  messages: ChatMessage[];
  format: Record<string, unknown>;
  options: {
    temperature: number;
    seed?: number;
    num_ctx: number;
    num_predict: number;
  };
}

/** Ollama との通信だけを持つ。テストでは偽物に差し替える(5.2) */
export interface OllamaClient {
  chat(request: ChatRequest): Promise<unknown>;
}

// ---- 入力の確認(3.3) ----

/** 前後の空白を除き、1文字ずつ(コードポイント単位で)数える */
export function countChars(text: string): number {
  return [...text.trim()].length;
}

const boundedText = (min: number, max: number) =>
  z
    .string()
    .transform((s) => s.trim())
    .refine((s) => countChars(s) >= min && countChars(s) <= max, {
      message: `${min}〜${max}文字で入力してください`,
    });

const evidenceSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("photo"), image: z.instanceof(Uint8Array) }),
  z.object({ kind: z.literal("text"), text: boundedText(1, 1000) }),
]);

export const judgeInputSchema = z
  .object({
    evidence: evidenceSchema,
    criterion: boundedText(1, 200),
    selfImage: boundedText(1, 100),
    temperature: z.number().min(0).max(1.5),
    votes: z.union([z.literal(1), z.literal(3), z.literal(5)]),
  })
  .refine((v) => v.temperature !== 0 || v.votes === 1, {
    // 温度0では同じ答えが繰り返されるだけ(3.1)。Web側で1に固定する前提で、黙って直さない
    message: "温度が0の時は votes を1にしてください",
    path: ["votes"],
  });

/** 外から来た値を確かめ、前後の空白を除いた JudgeInput を返す。不正なら invalid_input */
export function parseJudgeInput(value: unknown): JudgeInput {
  const result = judgeInputSchema.safeParse(value);
  if (!result.success) {
    const where = result.error.issues.map((i) => i.path.join(".") || "(全体)").join(", ");
    throw new JudgeError("invalid_input", `入力が正しくありません: ${where}`);
  }
  return result.data;
}
