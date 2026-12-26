import type { ReactNode } from "react";
import Art, { type ArtId } from "../art/Art";

export type PathNodeState = "next" | "todo" | "done";

interface PathNodeProps {
  state: PathNodeState;
  icon: ArtId;
  isLast?: boolean;
  children: ReactNode;
  testId?: string;
}

/**
 * ホームの「道」の1つ。左にアイコンの丸を置き、縦の線で次とつなぐ。
 * next(次にやる1つ)だけ大きく広げる。done は結果に関わらず同じ見た目(記録済み)
 */
export default function PathNode({ state, icon, isLast = false, children, testId }: PathNodeProps) {
  return (
    <li className="relative flex gap-3" data-state={state} data-testid={testId}>
      <div className="flex flex-col items-center">
        <span
          className={`flex shrink-0 items-center justify-center rounded-full border-2 border-b-4 ${
            state === "next"
              ? "size-14 border-primary bg-primary-tint"
              : state === "done"
                ? "size-12 border-primary bg-primary-tint"
                : "size-12 border-border bg-surface"
          }`}
          aria-hidden="true"
        >
          <Art id={state === "done" ? "icon-check" : icon} size={state === "next" ? 32 : 28} />
        </span>
        {!isLast && <span className="w-1.5 flex-1 rounded-full bg-border" aria-hidden="true" />}
      </div>
      <div className={`min-w-0 flex-1 ${isLast ? "" : "pb-4"}`}>
        {state === "next" ? (
          <div className="card border-primary p-4">{children}</div>
        ) : (
          <div
            className={`flex min-h-12 flex-wrap items-center gap-2 rounded-2xl px-3 py-2 ${
              state === "done" ? "bg-primary-tint" : "border-2 border-border bg-surface"
            }`}
          >
            {children}
          </div>
        )}
      </div>
    </li>
  );
}
