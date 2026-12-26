// ホームのカードの「AIに確認してもらう」(JUDGE_SPEC 8.2, 8.5)。「やった」ボタンは残し、これは任意
import { useState } from "react";
import type { Habit, Judgement } from "../../domain/types";
import { useBridge } from "../../judge/bridgeContext";
import {
  errorMessage,
  BRIDGE_OFFLINE_MESSAGE,
  NO_BRIDGE_MESSAGE,
  PHOTO_LOST_NOTE,
  UNREACHABLE_MESSAGE,
} from "../../judge/messages";
import { PhotoError, resizePhoto } from "../../judge/resizeImage";
import { canResend, resend, submit } from "../../judge/sync";
import BottomSheet from "./BottomSheet";
import Button from "./Button";
import { getBridgeUrl } from "../../judge/bridgeUrl";
import JudgeResult from "./JudgeResult";

const TEXT_MAX = 1000;

function SubmitSheet({
  habit,
  open,
  onClose,
}: {
  habit: Habit;
  open: boolean;
  onClose: () => void;
}) {
  const evidence = habit.judge?.evidence ?? "text";
  const [text, setText] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const textLength = [...text.trim()].length;
  const canSubmit =
    !busy &&
    (evidence === "photo"
      ? file !== null
      : textLength >= 1 && textLength <= TEXT_MAX);

  const handleSubmit = async () => {
    setError(null);
    setBusy(true);
    try {
      if (evidence === "photo") {
        if (!file) return;
        // 長い辺を1024px以下に縮め、JPEGにした画像だけを送る
        const image = await resizePhoto(file);
        await submit(habit, { kind: "photo", image });
      } else {
        await submit(habit, { kind: "text", text });
      }
      // 送信したら画面を閉じてよい。結果は裏で確かめる
      setText("");
      setFile(null);
      onClose();
    } catch (e) {
      setError(e instanceof PhotoError ? e.message : errorMessage(undefined));
    } finally {
      setBusy(false);
    }
  };

  return (
    <BottomSheet open={open} onClose={onClose} title="AIに確認してもらう">
      <p className="mb-2 text-sm text-gray-700 dark:text-gray-300">
        クリア条件: {habit.judge?.criterion}
      </p>
      {evidence === "photo" ? (
        <input
          type="file"
          accept="image/jpeg,image/png"
          capture="environment"
          aria-label="写真"
          onChange={(e) => setFile(e.target.files?.[0] ?? null)}
          className="mb-3 block w-full text-sm"
        />
      ) : (
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          aria-label="やったことの説明"
          placeholder="やったことを一行で"
          rows={3}
          className="mb-1 w-full rounded-lg border border-gray-300 px-3 py-2 dark:border-gray-600 dark:bg-gray-700 dark:text-gray-100"
        />
      )}
      {evidence === "text" && (
        <p className="mb-3 text-right text-xs text-gray-500">
          {textLength}/{TEXT_MAX}
        </p>
      )}
      {error && (
        <p className="mb-3 text-sm text-red-600 dark:text-red-400">{error}</p>
      )}
      <Button
        size="lg"
        className="w-full"
        disabled={!canSubmit}
        onClick={handleSubmit}
      >
        送る
      </Button>
    </BottomSheet>
  );
}

export default function JudgePanel({
  habit,
  latest,
}: {
  habit: Habit;
  latest?: Judgement;
}) {
  const { health, unreachable } = useBridge();
  const [sheetOpen, setSheetOpen] = useState(false);
  const [resending, setResending] = useState(false);
  if (!habit.judge?.enabled) return null;

  const pending =
    latest &&
    (latest.status === "sending" ||
      latest.status === "queued" ||
      latest.status === "running");
  const submitButton = health ? (
    <Button variant="secondary" size="sm" onClick={() => setSheetOpen(true)}>
      {latest ? "もう一度AIに確認してもらう" : "AIに確認してもらう"}
    </Button>
  ) : (
    <p className="text-xs text-gray-500 dark:text-gray-400">
      {getBridgeUrl()
        ? BRIDGE_OFFLINE_MESSAGE
        : `AIの確認は${NO_BRIDGE_MESSAGE}`}
    </p>
  );

  return (
    <div
      className="mt-3 border-t border-gray-100 pt-3 dark:border-gray-700"
      data-testid="judge-panel"
    >
      {latest?.status === "done" && <JudgeResult judgement={latest} />}

      {pending && latest && (
        <div className="space-y-1">
          <p className="text-sm text-gray-700 dark:text-gray-300">確認中</p>
          {latest.status === "sending" &&
            latest.errorCode === "send_failed" && (
              <>
                <p className="text-xs text-gray-500">
                  {errorMessage("send_failed")}
                </p>
                {latest.configSnapshot.evidence === "photo" && (
                  <p className="text-xs text-gray-500">{PHOTO_LOST_NOTE}</p>
                )}
                {canResend(latest.id) && (
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={resending}
                    onClick={async () => {
                      setResending(true);
                      await resend(latest.id).finally(() =>
                        setResending(false),
                      );
                    }}
                  >
                    もう一度送る
                  </Button>
                )}
              </>
            )}
          {unreachable && (
            <p className="text-xs text-gray-500">{UNREACHABLE_MESSAGE}</p>
          )}
        </div>
      )}

      {latest?.status === "error" && (
        <p className="mb-2 text-sm text-gray-700 dark:text-gray-300">
          {errorMessage(latest.errorCode)}
        </p>
      )}

      {!pending && <div className="mt-2">{submitButton}</div>}

      {sheetOpen && (
        <SubmitSheet
          habit={habit}
          open={sheetOpen}
          onClose={() => setSheetOpen(false)}
        />
      )}
    </div>
  );
}
