import { useEffect, useRef, type ReactNode } from "react";

interface BottomSheetProps {
  open: boolean;
  onClose: () => void;
  title?: string;
  children: ReactNode;
}

const SWIPE_CLOSE_PX = 80;

/** 下から出るシート。つまみを下に引くか、外側を押すか、Esc で閉じる */
export default function BottomSheet({ open, onClose, title, children }: BottomSheetProps) {
  const startY = useRef<number | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onCloseRef.current();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center">
      <div className="fade-enter absolute inset-0 bg-black/40" onClick={onClose} aria-hidden="true" />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="sheet-enter bottom-actions relative max-h-[90dvh] w-full max-w-lg overflow-y-auto rounded-t-3xl bg-surface px-4 pt-1"
      >
        <div
          className="flex h-8 touch-none items-center justify-center"
          onPointerDown={(e) => {
            startY.current = e.clientY;
          }}
          onPointerUp={(e) => {
            if (startY.current !== null && e.clientY - startY.current > SWIPE_CLOSE_PX) onClose();
            startY.current = null;
          }}
        >
          <span className="h-1.5 w-10 rounded-full bg-border" aria-hidden="true" />
        </div>
        {title && <h2 className="mb-4 text-h2">{title}</h2>}
        {children}
      </div>
    </div>
  );
}
