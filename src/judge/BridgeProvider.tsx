// bridge の有無と、未完了の判定の状態の取得(JUDGE_SPEC 8.5)
import { useEffect, useState, type ReactNode } from "react";
import { db } from "../db/db";
import { findBridge } from "./api";
import { BridgeContext, type BridgeState } from "./bridgeContext";
import { BRIDGE_URL_CHANGED, getBridgeUrl } from "./bridgeUrl";
import { syncPending } from "./sync";

/** 画面が表示されている間に状態を確かめる間隔 */
export const POLL_INTERVAL_MS = 5_000;

export function BridgeProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<BridgeState>({
    health: undefined,
    unreachable: false,
  });

  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setInterval> | undefined;

    const check = async (includeSending: boolean) => {
      const health = await findBridge(fetch, getBridgeUrl());
      if (cancelled) return;
      if (!health) {
        setState({ health: undefined, unreachable: true });
        return;
      }
      const outcome = await syncPending({ includeSending }).catch(
        () => "unreachable" as const,
      );
      if (!cancelled)
        setState({ health, unreachable: outcome === "unreachable" });
    };

    const stop = () => {
      if (timer) clearInterval(timer);
      timer = undefined;
    };
    // 定期の確認は、確認中(queued / running)の判定がある時だけ通信する。
    // 公開版(GitHub Pages)で、意味のない要求を5秒ごとに送らないため
    const tick = async () => {
      const pending = await db.judgements
        .where("status")
        .anyOf(["queued", "running"])
        .count();
      if (pending > 0 && !cancelled) await check(false);
    };
    const start = () => {
      stop();
      timer = setInterval(() => void tick(), POLL_INTERVAL_MS);
    };
    const onVisibility = () => {
      // 画面が表示されている間だけ確かめる
      if (document.visibilityState === "visible") {
        void tick();
        start();
      } else {
        stop();
      }
    };

    // アプリを開いた時にも、未完了のもの(送信中のまま残ったものを含む)を確かめる
    void check(true);
    if (document.visibilityState === "visible") start();
    document.addEventListener("visibilitychange", onVisibility);
    // 設定画面で PC のアドレスを変えたら、すぐ確かめ直す
    const onUrlChanged = () => void check(true);
    window.addEventListener(BRIDGE_URL_CHANGED, onUrlChanged);
    return () => {
      cancelled = true;
      stop();
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener(BRIDGE_URL_CHANGED, onUrlChanged);
    };
  }, []);

  return (
    <BridgeContext.Provider value={state}>{children}</BridgeContext.Provider>
  );
}
