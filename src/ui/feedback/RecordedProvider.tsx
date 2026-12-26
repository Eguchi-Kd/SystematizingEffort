import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { db } from "../../db/db";
import { emitRecorded } from "./feedback";
import { RecordedContext, type Notify } from "./useRecorded";

const AUTO_CLOSE_MS = 1200;

export function RecordedProvider({ children }: { children: ReactNode }) {
  const settings = useLiveQuery(() => db.settings.get("singleton"));
  const [text, setText] = useState<string | undefined>();
  const [key, setKey] = useState(0);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const settingsRef = useRef(settings);
  settingsRef.current = settings;

  const notify = useCallback<Notify>((message = "記録しました") => {
    emitRecorded(settingsRef.current);
    setText(message);
    setKey((k) => k + 1);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setText(undefined), AUTO_CLOSE_MS);
  }, []);

  useEffect(() => () => clearTimeout(timer.current), []);

  return (
    <RecordedContext.Provider value={notify}>
      {children}
      {text && <RecordedStrip key={key} text={text} onClose={() => setText(undefined)} />}
    </RecordedContext.Provider>
  );
}

/** 結果によって見た目を変えない帯 */
function RecordedStrip({ text, onClose }: { text: string; onClose: () => void }) {
  return (
    <div
      role="status"
      data-testid="recorded-strip"
      onClick={onClose}
      className="sheet-enter fixed inset-x-0 bottom-0 z-[60] mx-auto max-w-lg rounded-t-3xl border-t-2 border-primary bg-primary-tint px-4 pt-4 pb-[max(24px,env(safe-area-inset-bottom))]"
    >
      <div className="flex items-center gap-3">
        <CheckMark />
        <p className="text-h2">{text}</p>
      </div>
    </div>
  );
}

export function CheckMark({ size = 32 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" className="shrink-0 text-primary">
      <circle cx="12" cy="12" r="11" fill="currentColor" opacity="0.15" />
      <path
        className="check-draw"
        d="M6.5 12.5l3.5 3.5 7.5-8"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
