// 判定の全体の流れ(JUDGE_SPEC 5.4)。server はこの関数だけを呼ぶ
import { Buffer } from "node:buffer";
import { checkImage } from "./image.js";
import { parseReflection, parseVote } from "./parseVote.js";
import { buildJudgeRequest, buildReflectionRequest } from "./prompt.js";
import { tally } from "./tally.js";
import {
  countChars,
  type FinalVerdict,
  JudgeError,
  type JudgeOutput,
  type OllamaClient,
  parseJudgeInput,
  type TallyResult,
  type Vote,
} from "./types.js";

export const UNDECIDED_REASON = "判定が分かれたか、証拠から確認できませんでした";

/** 自分像への一言の上限の文字数(4.4)。前後の空白を除き、コードポイント単位で数える */
export const REFLECTION_MAX_CHARS = 60;
/** 一言が空・読めない・長すぎる時に送る最大の回数(最初の1回を含む。利用者の判断で 4.4 の「1回だけ」から変えた) */
export const REFLECTION_MAX_ATTEMPTS = 3;

export interface RunJudgeOptions {
  model: string;
}

function isFinal(result: TallyResult): result is FinalVerdict {
  return result !== "continue";
}

async function fetchReflection(
  client: OllamaClient,
  model: string,
  args: Parameters<typeof buildReflectionRequest>[0],
): Promise<string> {
  // 失敗しても判定は成功とする(4.4)。
  // 空・読めない・60文字を超える時だけ、最大 REFLECTION_MAX_ATTEMPTS 回まで送る。
  // 通信の失敗・HTTP エラー・時間切れなどの例外では送り直さない(時間切れは1回で120秒かかるため)
  const request = buildReflectionRequest(args, model);
  for (let attempt = 1; attempt <= REFLECTION_MAX_ATTEMPTS; attempt++) {
    let reflection: string;
    try {
      reflection = parseReflection(await client.chat(request));
    } catch {
      return "";
    }
    if (reflection !== "" && countChars(reflection) <= REFLECTION_MAX_CHARS) return reflection;
  }
  return "";
}

/**
 * 1票ずつ順番に呼び、多数決が決まった時点で止める(並列にはしない。VRAM が足りなくなるため)。
 * 接続失敗、HTTP エラー、時間切れは、その場で全体を失敗とする
 */
export async function runJudge(
  rawInput: unknown,
  client: OllamaClient,
  options: RunJudgeOptions,
): Promise<JudgeOutput> {
  const started = performance.now();
  const input = parseJudgeInput(rawInput);

  // 写真なら、確認と Base64 への変換を1回だけ行う
  let imageBase64: string | undefined;
  if (input.evidence.kind === "photo") {
    checkImage(input.evidence.image);
    imageBase64 = Buffer.from(input.evidence.image).toString("base64");
  }

  const votes: Vote[] = [];
  let result: TallyResult = tally([], input.votes);
  for (let seed = 1; !isFinal(result) && seed <= input.votes; seed++) {
    const voteStarted = performance.now();
    const body = await client.chat(buildJudgeRequest(input, imageBase64, options.model, seed));
    const vote = parseVote(body);
    votes.push({ ...vote, elapsedMs: Math.round(performance.now() - voteStarted) });
    result = tally(
      votes.map((v) => v.verdict),
      input.votes,
    );
  }

  if (votes.every((v) => v.verdict === "invalid")) {
    throw new JudgeError("model_output_invalid", "有効な票が1つもありませんでした");
  }
  if (!isFinal(result)) {
    // tally は planned 票がそろえば必ず決まるので、ここには来ない
    throw new JudgeError("internal", "多数決が決まりませんでした");
  }

  let reason = UNDECIDED_REASON;
  let reflection = "";
  if (result !== "undecided") {
    const adopted = votes.find((v) => v.verdict === result);
    if (!adopted) throw new JudgeError("internal", "採用する票が見つかりませんでした");
    reason = adopted.reason;
    reflection = await fetchReflection(client, options.model, {
      selfImage: input.selfImage,
      criterion: input.criterion,
      verdict: result,
      observation: adopted.observation,
    });
  }

  return { verdict: result, reason, reflection, votes, elapsedMs: Math.round(performance.now() - started) };
}
