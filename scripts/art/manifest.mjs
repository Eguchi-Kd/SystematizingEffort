// アプリで使う画像の一覧。scripts/art/generate.mjs が PixelLab の API で作り、public/art/ に置く。
// 案内役「メバエ」はこのアプリのために考えたオリジナルの姿(種から芽が2枚出た小さな生き物)。
// 表情は1種類だけにする。記録の結果(やった/記録なし、clear/not_clear)で絵を変えない。

const MASCOT =
  "a small round cream colored seed creature with one short green sprout with two leaves on top of its head, " +
  "two simple black dot eyes, calm neutral face, tiny stubby feet, cute chibi, centered, full body";

const ICON_STYLE = "simple flat pixel art app icon, centered, bold readable silhouette, soft rounded shapes";

/** @typedef {{ id: string, description: string, width: number, height: number, outline?: string, shading?: string, detail?: string, seed: number }} ArtItem */

/** @type {ArtItem[]} */
export const ART = [
  // 案内役(表情は同じ。ポーズだけ変える)
  { id: "mascot-wave", description: `${MASCOT}, waving one small hand`, width: 96, height: 96, seed: 101 },
  { id: "mascot-point", description: `${MASCOT}, pointing to the right side with one small hand`, width: 96, height: 96, seed: 102 },
  { id: "mascot-read", description: `${MASCOT}, holding and reading a small open notebook`, width: 96, height: 96, seed: 103 },
  { id: "mascot-sit", description: `${MASCOT}, sitting down quietly on the ground`, width: 96, height: 96, seed: 104 },

  // 下部タブ
  { id: "tab-home", description: `${ICON_STYLE}, a small cozy house with a blue roof`, width: 32, height: 32, seed: 201 },
  { id: "tab-review", description: `${ICON_STYLE}, a small bar chart with three blue bars`, width: 32, height: 32, seed: 202 },
  { id: "tab-habits", description: `${ICON_STYLE}, a small green sprout growing in a brown flower pot`, width: 32, height: 32, seed: 203 },
  { id: "tab-settings", description: `${ICON_STYLE}, a single light gray metal gear cog with a round hole in the middle, no background, no frame`, width: 32, height: 32, seed: 214 },

  // 道のノードとボタン
  { id: "icon-plus", description: `${ICON_STYLE}, a thick white plus sign on a blue round button`, width: 32, height: 32, seed: 301 },
  { id: "icon-check", description: `${ICON_STYLE}, a thick blue check mark in a light blue circle`, width: 32, height: 32, seed: 302 },
  { id: "icon-habit", description: `${ICON_STYLE}, a blue flag on a short pole`, width: 32, height: 32, seed: 303 },
  { id: "icon-reason", description: `${ICON_STYLE}, a speech bubble with a question mark`, width: 32, height: 32, seed: 304 },
  { id: "icon-weekly", description: `${ICON_STYLE}, a clipboard with a checklist`, width: 32, height: 32, seed: 305 },
  { id: "icon-judge", description: `${ICON_STYLE}, a small camera with a blue lens`, width: 32, height: 32, seed: 306 },
  { id: "icon-calendar", description: `${ICON_STYLE}, a small calendar page with a red top binding and a simple grid of squares, no letters, no numbers, no text`, width: 32, height: 32, seed: 317 },
  { id: "icon-backup", description: `${ICON_STYLE}, a box with a down arrow, saving a file`, width: 32, height: 32, seed: 308 },
];
