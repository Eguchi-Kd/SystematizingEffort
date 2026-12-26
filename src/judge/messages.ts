// AI審判の画面の言葉(JUDGE_SPEC 8.3, 8.5)。「失敗」とは書かない
import type { FinalVerdict } from "../domain/types";
import { UNREADABLE_PHOTO_MESSAGE } from "./resizeImage";

export const VERDICT_LABEL: Record<FinalVerdict, string> = {
  clear: "できていました",
  not_clear: "まだのようです",
  undecided: "判断できませんでした",
};

export const UNREACHABLE_MESSAGE = "PCにつながりません。後で確認します";
export const NO_BRIDGE_MESSAGE = "設定でPCのアドレスを入れると使えます";
export const BRIDGE_OFFLINE_MESSAGE =
  "PCにつながりません。PCの電源、bridge、Tailscale が動いているか確かめてください";
export const JUDGE_ONLY_NOTE = "この習慣はAIの確認で記録します";
export const JUDGE_ONLY_PAST_NOTE = "AIの確認で記録する習慣です";
export const PHOTO_LOST_NOTE = "写真は、画面を閉じると失われます";

const ERROR_MESSAGES: Record<string, string> = {
  send_failed: "PCに送れませんでした。同じ内容でもう一度送れます",
  upload_lost: "送信が途中で止まりました。もう一度提出してください",
  lost: "PCに確認の記録が見つかりませんでした。もう一度提出してください",
  image_unreadable: UNREADABLE_PHOTO_MESSAGE,
  invalid_input: "入力の内容を確かめて、もう一度提出してください",
  ollama_unreachable:
    "PCのAI(Ollama)に接続できませんでした。Ollamaが動いているか確かめてください",
  ollama_http_error: "PCのAI(Ollama)からの応答を読み取れませんでした",
  timeout: "AIの応答が時間内に届きませんでした",
  model_output_invalid:
    "AIの答えを読み取れませんでした。もう一度提出してください",
  interrupted: "確認が途中で止まりました。もう一度提出してください",
};

export function errorMessage(code: string | undefined): string {
  return (
    (code && ERROR_MESSAGES[code]) ||
    "確認中に問題が起きました。もう一度提出してください"
  );
}
