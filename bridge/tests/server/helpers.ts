import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import type { JudgeInput, JudgeOutput } from "../../src/judge/types.js";

export async function tempDir(): Promise<{ dir: string; cleanup: () => Promise<void> }> {
  const dir = await mkdtemp(path.join(os.tmpdir(), "bridge-test-"));
  return { dir, cleanup: () => rm(dir, { recursive: true, force: true }) };
}

export function output(verdict: JudgeOutput["verdict"] = "clear"): JudgeOutput {
  return {
    verdict,
    reason: "理由",
    reflection: "一言",
    votes: [{ verdict: verdict === "undecided" ? "unsure" : verdict, observation: "観察", reason: "理由", elapsedMs: 1 }],
    elapsedMs: 1,
  };
}

export interface Deferred<T> {
  promise: Promise<T>;
  resolve: (value: T) => void;
  reject: (error: unknown) => void;
}

export function deferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

/** 呼ばれた入力を記録し、同時に動いた数の最大を数える偽の judge */
export function recordingJudge(impl: (input: JudgeInput, call: number) => Promise<JudgeOutput> = async () => output()) {
  const calls: JudgeInput[] = [];
  let active = 0;
  let maxActive = 0;
  const judge = async (input: JudgeInput) => {
    calls.push(input);
    active++;
    maxActive = Math.max(maxActive, active);
    try {
      return await impl(input, calls.length);
    } finally {
      active--;
    }
  };
  return {
    judge,
    calls,
    get maxActive() {
      return maxActive;
    },
  };
}

export const JPEG = (size = 64): Uint8Array => {
  const b = new Uint8Array(size);
  b.set([0xff, 0xd8, 0xff, 0xe0]);
  return b;
};

export const uuid = (n: number): string => `00000000-0000-4000-8000-${n.toString().padStart(12, "0")}`;

export async function waitFor(check: () => boolean | Promise<boolean>, timeoutMs = 3000): Promise<void> {
  const start = Date.now();
  while (!(await check())) {
    if (Date.now() - start > timeoutMs) throw new Error("待ち時間を超えました");
    await new Promise((r) => setTimeout(r, 10));
  }
}
