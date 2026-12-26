import "fake-indexeddb/auto";
import "@testing-library/jest-dom/vitest";

// Node 25 以降は自前の localStorage を持ち、--localstorage-file を付けないと undefined を返す。
// それが jsdom の localStorage を隠してしまうので、テストではメモリ上の localStorage を置く
if (typeof globalThis.localStorage === "undefined") {
  const data = new Map<string, string>();
  const memoryStorage: Storage = {
    get length() {
      return data.size;
    },
    clear: () => data.clear(),
    getItem: (key) => data.get(String(key)) ?? null,
    key: (index) => [...data.keys()][index] ?? null,
    removeItem: (key) => void data.delete(String(key)),
    setItem: (key, value) => void data.set(String(key), String(value)),
  };
  Object.defineProperty(globalThis, "localStorage", {
    value: memoryStorage,
    configurable: true,
    writable: true,
  });
}
