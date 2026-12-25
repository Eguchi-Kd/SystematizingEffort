// public/404.html が sessionStorage に保存した行き先を読み、URL を元に戻す。
// React Router が URL を読む前（描画の前）に1回だけ呼ぶ。
// redirect には base を除いたパス（例: /habits）が入っている。
export function restoreRedirect(
  storage: Pick<Storage, "getItem" | "removeItem">,
  history: Pick<History, "replaceState">,
  baseUrl: string,
): void {
  const redirect = storage.getItem("redirect");
  if (redirect === null) return;
  storage.removeItem("redirect");

  // 同じサイト内のパスだけを受け付ける。// で始まる値は別のホストを指すので拒否する
  if (!redirect.startsWith("/") || redirect.startsWith("//")) return;

  const base = baseUrl.endsWith("/") ? baseUrl.slice(0, -1) : baseUrl;
  history.replaceState(null, "", base + redirect);
}
