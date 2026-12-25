// 判定の全体の流れ(JUDGE_SPEC 5.4)。server はこの関数だけを呼ぶ
import { Buffer } from "node:buffer";
import { checkImage } from "./image.js";
import { parseReflection, parseVote } from "./parseVote.js";
import { buildJudgeRequest, buildReflectionRequest } from "./prompt.js";
import { tally } from "./tally.js";
import {
  type FinalVerdict,
  JudgeError,
  type JudgeOutput,
  type OllamaClient,
  parseJudgeInput,
  type TallyResult,
  type Vote,
} from "./types.js";

export const UNDECIDED_REASON = "判定が分かれたか、証拠から確認できませんでした";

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
  // 失敗しても判定は成功とする(4.4)。1回だけ呼び、どんな失敗でも空文字にする
  try {
    return parseReflection(await client.chat(buildReflectionRequest(args, model)));
  } catch {
    return "";
  }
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
