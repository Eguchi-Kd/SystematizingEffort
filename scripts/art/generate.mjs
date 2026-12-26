// 開発用: PixelLab の API(v2 create-image-pixflux)で画像を作り、public/art/<id>.png に保存する。
// アプリの実行中は PixelLab に通信しない。作った PNG をリポジトリに入れて配信する。
//
//   $env:PIXELLAB_TOKEN = "..."            # PowerShell。トークンはファイルに書かない
//   node scripts/art/generate.mjs --dry-run # 作る予定だけ表示(通信しない)
//   node scripts/art/generate.mjs           # まだない画像だけ作る
//   node scripts/art/generate.mjs --only mascot-wave --force  # 1枚だけ作り直す
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { ART } from "./manifest.mjs";
import { trimPng } from "./trim.mjs";

const API = "https://api.pixellab.ai/v2";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const outDir = path.join(root, "public", "art");

const args = process.argv.slice(2);
const dryRun = args.includes("--dry-run");
const force = args.includes("--force");
const onlyIndex = args.indexOf("--only");
const only = onlyIndex >= 0 ? args[onlyIndex + 1]?.split(",") : undefined;

const items = ART.filter((a) => !only || only.includes(a.id)).filter(
  (a) => force || !fs.existsSync(path.join(outDir, `${a.id}.png`)),
);
console.log(`作る画像: ${items.length}枚 ${items.map((a) => a.id).join(", ")}`);
if (dryRun || items.length === 0) process.exit(0);

const token = process.env.PIXELLAB_TOKEN;
if (!token) {
  console.error("環境変数 PIXELLAB_TOKEN がありません");
  process.exit(1);
}
const headers = { Authorization: `Bearer ${token}`, "Content-Type": "application/json" };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function balance() {
  const res = await fetch(`${API}/balance`, { headers });
  if (!res.ok) throw new Error(`balance: HTTP ${res.status}`);
  return res.json();
}

async function generate(item) {
  const body = {
    description: item.description,
    image_size: { width: item.width, height: item.height },
    outline: item.outline ?? "single color black outline",
    shading: item.shading ?? "basic shading",
    detail: item.detail ?? "medium detail",
    no_background: true,
    seed: item.seed,
  };
  for (let attempt = 1; attempt <= 4; attempt++) {
    const res = await fetch(`${API}/create-image-pixflux`, { method: "POST", headers, body: JSON.stringify(body) });
    if (res.status === 429 || res.status === 529) {
      await sleep(5000 * attempt);
      continue;
    }
    if (!res.ok) throw new Error(`${item.id}: HTTP ${res.status} ${(await res.text()).slice(0, 200)}`);
    const data = await res.json();
    const b64 = String(data.image.base64).replace(/^data:image\/\w+;base64,/, "");
    return { png: Buffer.from(b64, "base64"), usd: data.usage?.usd };
  }
  throw new Error(`${item.id}: 混んでいて作れませんでした`);
}

fs.mkdirSync(outDir, { recursive: true });
console.log("残高(前):", JSON.stringify(await balance()));
let spent = 0;
for (const item of items) {
  const { png, usd } = await generate(item);
  // 生の画像は余白が多いので、絵の周りで切り出してから保存する
  fs.writeFileSync(path.join(outDir, `${item.id}.png`), trimPng(png));
  spent += usd ?? 0;
  console.log(`作りました ${item.id} (${png.length} bytes, $${usd ?? "?"})`);
}
console.log(`合計 $${spent.toFixed(3)}`);
console.log("残高(後):", JSON.stringify(await balance()));
