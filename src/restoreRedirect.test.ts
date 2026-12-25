import { describe, expect, it, vi } from "vitest";
import { restoreRedirect } from "./restoreRedirect";

function setup(value: string | null) {
  const store = new Map<string, string>();
  if (value !== null) store.set("redirect", value);
  const storage = {
    getItem: (k: string) => store.get(k) ?? null,
    removeItem: (k: string) => void store.delete(k),
  };
  const history = { replaceState: vi.fn() };
  return { store, storage, history };
}

describe("restoreRedirect", () => {
  it("保存された行き先へ base 付きで置き換え、値を消す", () => {
    const { store, storage, history } = setup("/habits");
    restoreRedirect(storage, history, "/SystematizingEffort/");
    expect(history.replaceState).toHaveBeenCalledWith(null, "", "/SystematizingEffort/habits");
    expect(store.has("redirect")).toBe(false);
  });

  it("値がなければ何もしない", () => {
    const { storage, history } = setup(null);
    restoreRedirect(storage, history, "/SystematizingEffort/");
    expect(history.replaceState).not.toHaveBeenCalled();
  });

  it.each(["//evil.example/x", "habits", "https://evil.example/"])(
    "不正な値 %s は使わずに消す",
    (value) => {
      const { store, storage, history } = setup(value);
      restoreRedirect(storage, history, "/SystematizingEffort/");
      expect(history.replaceState).not.toHaveBeenCalled();
      expect(store.has("redirect")).toBe(false);
    },
  );
});
