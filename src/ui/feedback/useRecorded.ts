import { createContext, useContext } from "react";

export type Notify = (text?: string) => void;

export const RecordedContext = createContext<Notify>(() => {});

/** 記録した直後に呼ぶ。下から「記録しました」の帯を出し、音と振動を出す */
export function useRecorded(): Notify {
  return useContext(RecordedContext);
}
