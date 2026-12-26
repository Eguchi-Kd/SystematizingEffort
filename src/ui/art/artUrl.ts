// PixelLab で作ったドット絵(public/art/)の名前と場所。一覧は scripts/art/manifest.mjs
export type ArtId =
  | "mascot-wave"
  | "mascot-point"
  | "mascot-read"
  | "mascot-sit"
  | "tab-home"
  | "tab-review"
  | "tab-habits"
  | "tab-settings"
  | "icon-plus"
  | "icon-check"
  | "icon-habit"
  | "icon-reason"
  | "icon-weekly"
  | "icon-judge"
  | "icon-calendar"
  | "icon-backup";

export function artUrl(id: ArtId): string {
  return `${import.meta.env.BASE_URL}art/${id}.png`;
}
