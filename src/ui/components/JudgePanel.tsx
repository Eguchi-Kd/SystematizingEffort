// ホームのカードの AI審判(JUDGE_SPEC 8.2, 8.5)。
// AI審判を使う習慣は、ここからの提出だけで記録する(利用者の依頼。「やった」は出さない)。
// 写真の習慣は、大きな撮影ボタンから直接カメラを開く
import { useEffect, useRef, useState } from "react";
import type { Habit, Judgement } from "../../domain/types";
import { useBridge } from "../../judge/bridgeContext";
import {
  errorMessage,
  BRIDGE_OFFLINE_MESSAGE,
  JUDGE_ONLY_NOTE,
  NO_BRIDGE_MESSAGE,
  PHOTO_LOST_NOTE,
  UNREACHABLE_MESSAGE,
} from "../../judge/messages";
import { PhotoError, resizePhoto } from "../../judge/resizeImage";
import { canResend, resend, submit } from "../../judge/sync";
import BottomSheet from "./BottomSheet";
import FieldLabel from "./FieldLabel";
import Button from "./Button";
import { getBridgeUrl } from "../../judge/bridgeUrl";
import JudgeResult from "./JudgeResult";

const TEXT_MAX = 1000;

/** カメラの絵(飾り。読み上げない) */
function CameraIcon({ size = 24 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2.2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M4 8h3l1.5-2.5h7L17 8h3a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z" />
      <circle cx="12" cy="13" r="3.5" />
    </svg>
  );
}

/** 選んだ写真の見本。jsdom など URL.createObjectURL がない所では出さない */
function usePreviewUrl(file: File | null): string | null {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!file || typeof URL.createObjectURL !== "function") {
      setUrl(null);
      return;
    }
    const u = URL.createObjectURL(file);
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [file]);
  return url;
}

function SubmitSheet({
  habit,
  open,
  file,
  onRetake,
  onClose,
}: {
  habit: Habit;
  open: boolean;
  /** 写真の習慣で、撮った写真 */
  file: File | null;
  /** 写真を撮り直す(カメラを開く) */
  onRetake: () => void;
  onClose: () => void;
}) {
  const evidence = habit.judge?.evidence ?? "text";
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // 文章が空・長すぎるまま「送る」を押した後だけ、見出しの隣に理由を出す
  const [showTextError, setShowTextError] = useState(false);
  const preview = usePreviewUrl(evidence === "photo" ? file : null);
  const textLength = [...text.trim()].length;
  const textError =
    textLength === 0
      ? "入力してください"
      : textLength > TEXT_MAX
        ? `${TEXT_MAX}文字以内にしてください`
        : undefined;
  // 写真は撮ってからこの画面を開くので、ふつうは必ずある
  const canSubmit = !busy && (evidence === "photo" ? file !== null : true);

  const handleSubmit = async () => {
    if (evidence === "text" && textError) {
      setShowTextError(true);
      return;
    }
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
      onClose();
    } catch (e) {
      setError(e instanceof PhotoError ? e.message : errorMessage(undefined));
    } finally {
      setBusy(false);
    }
  };

  return (
    <BottomSheet open={open} onClose={onClose} title="AIに確認してもらう">
      <p className="mb-3 text-sm">クリア条件: {habit.judge?.criterion}</p>
      {evidence === "photo" ? (
        <div className="mb-3 space-y-2">
          {preview && (
            <img
              src={preview}
              alt="撮った写真"
              className="max-h-64 w-full rounded-2xl border-2 border-border object-contain"
            />
          )}
          <Button
            variant="secondary"
            size="lg"
            block
            onClick={onRetake}
            disabled={busy}
          >
            <CameraIcon />
            {file ? "撮り直す" : "写真を撮る"}
          </Button>
        </div>
      ) : (
        <>
          <FieldLabel htmlFor={`judge-text-${habit.id}`} error={showTextError ? textError : undefined}>
            やったこと
          </FieldLabel>
          <textarea
            id={`judge-text-${habit.id}`}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="例: 床の物を棚に戻した"
            rows={3}
            className="mb-1 field"
          />
          <p className="mb-3 text-right text-caption text-text-2">
            {textLength}/{TEXT_MAX}
          </p>
        </>
      )}
      {error && <p className="mb-3 text-sm text-danger">{error}</p>}
      <Button
        size="lg"
        className="w-full"
        disabled={!canSubmit}
        onClick={handleSubmit}
      >
        {evidence === "photo" ? "AIに送る" : "送る"}
      </Button>
    </BottomSheet>
  );
}

export default function JudgePanel({
  habit,
  latest,
  done = false,
  prominent = false,
}: {
  habit: Habit;
  latest?: Judgement;
  /** 今日の記録が済んでいれば、提出ボタンを出さない */
  done?: boolean;
  /** 次にやること(道で大きく広げた1つ)なら、ボタンを大きく出す */
  prominent?: boolean;
}) {
  const { health, unreachable } = useBridge();
  const [sheetOpen, setSheetOpen] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [resending, setResending] = useState(false);
  const cameraInput = useRef<HTMLInputElement>(null);
  if (!habit.judge?.enabled) return null;
  const evidence = habit.judge.evidence;

  const openCamera = () => cameraInput.current?.click();

  const pending =
    latest &&
    (latest.status === "sending" ||
      latest.status === "queued" ||
      latest.status === "running");
  const again = latest !== undefined;
  const submitButton = health ? (
    evidence === "photo" ? (
      <Button
        size={prominent ? "lg" : "md"}
        block
        onClick={openCamera}
        aria-label={again ? "もう一度写真を撮って確認" : "写真を撮って記録"}
      >
        <CameraIcon size={prominent ? 28 : 24} />
        {again ? "もう一度写真を撮って確認" : "写真を撮って記録"}
      </Button>
    ) : (
      <Button
        size={prominent ? "lg" : "md"}
        block
        onClick={() => setSheetOpen(true)}
      >
        {again ? "もう一度AIに確認してもらう" : "AIに確認してもらう"}
      </Button>
    )
  ) : (
    <div className="space-y-0.5">
      <p className="text-caption text-text-2">{JUDGE_ONLY_NOTE}</p>
      <p className="text-caption text-text-2">
        {getBridgeUrl()
          ? BRIDGE_OFFLINE_MESSAGE
          : `AIの確認は${NO_BRIDGE_MESSAGE}`}
      </p>
    </div>
  );

  return (
    <div
      className="mt-3 border-t-2 border-border pt-3"
      data-testid="judge-panel"
    >
      {/* 撮影ボタンから開くカメラ。見た目は撮影ボタンに任せる */}
      {evidence === "photo" && (
        <input
          ref={cameraInput}
          type="file"
          accept="image/jpeg,image/png"
          capture="environment"
          aria-label="写真"
          className="hidden"
          onChange={(e) => {
            const picked = e.target.files?.[0];
            // 同じ写真を選び直しても onChange が届くよう、値を空に戻す
            e.target.value = "";
            if (!picked) return;
            setFile(picked);
            setSheetOpen(true);
          }}
        />
      )}

      {latest?.status === "done" && <JudgeResult judgement={latest} />}

      {pending && latest && (
        <div className="space-y-1">
          <p className="text-sm">確認中</p>
          {latest.status === "sending" &&
            latest.errorCode === "send_failed" && (
              <>
                <p className="text-caption text-text-2">
                  {errorMessage("send_failed")}
                </p>
                {latest.configSnapshot.evidence === "photo" && (
                  <p className="text-caption text-text-2">{PHOTO_LOST_NOTE}</p>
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
            <p className="text-caption text-text-2">{UNREACHABLE_MESSAGE}</p>
          )}
        </div>
      )}

      {latest?.status === "error" && (
        <p className="mb-2 text-sm">{errorMessage(latest.errorCode)}</p>
      )}

      {!pending && !done && <div className="mt-2">{submitButton}</div>}

      {sheetOpen && (
        <SubmitSheet
          habit={habit}
          open={sheetOpen}
          file={file}
          onRetake={openCamera}
          onClose={() => {
            setSheetOpen(false);
            setFile(null);
          }}
        />
      )}
    </div>
  );
}
