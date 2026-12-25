// bridge の状態を画面で共有する(JUDGE_SPEC 8.5)
import { createContext, useContext } from "react";
import type { BridgeHealth } from "./api";

export interface BridgeState {
  /** bridge があれば中身。公開版や、PCにつながらない時は undefined */
  health: BridgeHealth | undefined;
  /** 最後の状態の取得で、PCにつながらなかった */
  unreachable: boolean;
}

export const BridgeContext = createContext<BridgeState>({
  health: undefined,
  unreachable: false,
});

export function useBridge(): BridgeState {
  return useContext(BridgeContext);
}
