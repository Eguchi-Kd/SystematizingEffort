// GitHub Pages などから使う時の、PC(bridge)のアドレス。端末ごとに localStorage に置く。
// 書き出し(エクスポート)には含めない(PCのホスト名をファイルに残さないため)
const STORAGE_KEY = "effort-system.bridgeUrl";
/** 設定が変わったことを知らせるイベント(BridgeProvider が確かめ直す) */
export const BRIDGE_URL_CHANGED = "effort-system:bridge-url-changed";

const LOCAL_HOSTS = new Set(["127.0.0.1", "localhost"]);

export class BridgeUrlError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "BridgeUrlError";
  }
}

/**
 * 入力されたアドレスを起点(https://host)にそろえる。パスは捨てる。
 * 写真を暗号化せずに送らないよう、https だけ使える(PC自身の 127.0.0.1 と localhost は http も可)
 */
export function normalizeBridgeUrl(input: string): string {
  const trimmed = input.trim();
  const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  let url: URL;
  try {
    url = new URL(withScheme);
  } catch {
    throw new BridgeUrlError("アドレスとして読めません。例: https://my-pc.tailXXXX.ts.net");
  }
  if (url.username !== "" || url.password !== "") {
    throw new BridgeUrlError("アドレスに利用者名やパスワードは入れられません");
  }
  const local = LOCAL_HOSTS.has(url.hostname);
  if (url.protocol !== "https:" && !(local && url.protocol === "http:")) {
    throw new BridgeUrlError("https で始まるアドレスにしてください(写真を暗号化して送るため)");
  }
  if (!url.hostname.includes(".") && !local) {
    throw new BridgeUrlError("ホスト名は 〇〇.tailXXXX.ts.net まで全部入れてください");
  }
  return url.origin;
}

/** 保存したアドレス。ないか、壊れていれば undefined */
export function getBridgeUrl(): string | undefined {
  let raw: string | null;
  try {
    raw = localStorage.getItem(STORAGE_KEY);
  } catch {
    return undefined;
  }
  if (!raw) return undefined;
  try {
    return normalizeBridgeUrl(raw);
  } catch {
    return undefined;
  }
}

/** アドレスを保存する。undefined で消す。保存できない値なら BridgeUrlError */
export function setBridgeUrl(value: string | undefined): void {
  if (value === undefined || value.trim() === "") {
    localStorage.removeItem(STORAGE_KEY);
  } else {
    localStorage.setItem(STORAGE_KEY, normalizeBridgeUrl(value));
  }
  window.dispatchEvent(new Event(BRIDGE_URL_CHANGED));
}
