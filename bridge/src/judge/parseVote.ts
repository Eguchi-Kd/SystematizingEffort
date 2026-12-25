// Ollama の応答を読む(JUDGE_SPEC 4.3)。通信もファイル操作もしない純粋な関数
import { JudgeError, type Vote } from "./types.js";

const INVALID: Omit<Vote, "elapsedMs"> = { verdict: "invalid", observation: "", reason: "" };
const VOTE_VERDICTS = ["clear", "not_clear", "unsure"] as const;
type VoteVerdict = (typeof VOTE_VERDICTS)[number];

function isVoteVerdict(value: unknown): value is VoteVerdict {
  return VOTE_VERDICTS.some((v) => v === value);
}

type Json = Record<string, unknown>;

function isObject(value: unknown): value is Json {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** 手順1:応答全体を JSON のオブジェクトとして読む。読めなければ ollama_http_error */
function readBody(body: unknown): Json {
  let value = body;
  if (typeof value === "string") {
    try {
      value = JSON.parse(value);
    } catch (cause) {
      throw new JudgeError("ollama_http_error", "Ollama の応答が JSON ではありません", { cause });
    }
  }
  if (!isObject(value)) throw new JudgeError("ollama_http_error", "Ollama の応答の形が正しくありません");
  return value;
}

/** 手順2:前後の空白と、全体を囲むコードブロックの記号を外す */
function unwrap(text: string): string {
  const trimmed = text.trim();
  const fenced = /^```[A-Za-z]*[ \t]*\r?\n?([\s\S]*?)\r?\n?```$/.exec(trimmed);
  return (fenced?.[1] ?? trimmed).trim();
}

function tryParse(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

/**
 * 手順2〜4:答えの JSON を取り出す。
 * content は、そのまま読めなければ最初の { から最後の } までを読む。
 * content が空の時だけ thinking を見るが、部分的な切り出しはしない(考えている途中の案を拾わないため)
 */
function extractAnswer(body: Json): unknown {
  // 手順6:途中で切れた答えは使わない
  if (body.done_reason === "length") return undefined;
  const message = body.message;
  if (!isObject(message)) return undefined;
  const content = message.content;
  if (typeof content !== "string") return undefined;

  const text = unwrap(content);
  if (text !== "") {
    const whole = tryParse(text);
    if (whole !== undefined) return whole;
    const start = text.indexOf("{");
    const end = text.lastIndexOf("}");
    if (start === -1 || end <= start) return undefined;
    return tryParse(text.slice(start, end + 1));
  }

  const thinking = message.thinking;
  if (typeof thinking !== "string") return undefined;
  const thought = unwrap(thinking);
  return thought === "" ? undefined : tryParse(thought);
}

function nonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim() !== "";
}

/** 1票分の応答を読む。不正なら invalid(文章から単語を探す救済はしない) */
export function parseVote(body: unknown): Omit<Vote, "elapsedMs"> {
  const answer = extractAnswer(readBody(body));
  if (!isObject(answer)) return INVALID;
  const { observation, verdict, reason } = answer;
  if (!isVoteVerdict(verdict)) return INVALID;
  if (!nonEmptyString(observation) || !nonEmptyString(reason)) return INVALID;
  return { verdict, observation: observation.trim(), reason: reason.trim() };
}

/** 自分像への一言を読む(4.4。読み取りは 4.3 と同じ)。取れなければ空文字 */
export function parseReflection(body: unknown): string {
  const answer = extractAnswer(readBody(body));
  if (!isObject(answer) || !nonEmptyString(answer.reflection)) return "";
  return answer.reflection.trim();
}
