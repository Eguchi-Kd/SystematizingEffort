# 推測による実装判断の記録

- Node 20.18.0 との互換性のため Vite 6 / Vitest 3 / TypeScript 5.8 を採用（最新の Vite 8 は Node ^20.19.0 を要求するため）
- PWA アイコンは SVG（public/icon.svg）を使用。SPEC は 192/512px PNG を想定しているが、SVG は全サイズで鮮明かつ1ファイルで完結するため採用
- チャートライブラリは Recharts を採用（ComposedChart で Bar + Line を1つのグラフに描画）
- prevMissed パターンのラベルは「前回が未達成の翌日」とした（SPEC に具体的なラベル指定なし）
- デモシードデータは `?seed=demo` クエリパラメータで動的 import し、ビルドサイズへの影響を最小化
- .ics エクスポートの DTEND は DTSTART + amount 分として計算（SPEC に明記なし）
- オンボーディングは初回アクセス時に自動リダイレクト。設定画面から再診断可能
- HabitEditPage に funNote（楽しくする工夫）欄を全ペルソナで表示（notfun 以外でも編集可能にした方が柔軟）

## AI審判 M0 調査（2026-12-25、judge ブランチ、基点 d7c5a0e）

### 既存コードと JUDGE_SPEC 14章の比較
- コミットは d7c5a0e のまま。14.1 の構成は実物と一致（vite 6.4.4 / react 19.3.0 / TS 5.8.3 / react-router 7.18.4 / dexie 4.4.6 / zod 4.6.7 / vitest 3.2.7 / tailwind 4.3.3 / vite-plugin-pwa 1.3.0、DB名 effort-system 版1、6テーブル、logs は &[habitId+date]）
- テスト 65件通過、lint エラー0、`npm run build` 成功（Node 26.13.0 で実行）
- 14.2-1：コードの状態は記述どおり（BrowserRouter に basename なし、src/vite-env.d.ts なし、vite.config.ts は関数形式でない）。画面が空になる現象そのものは M0 ではブラウザで再現していない
- 14.2-2：記述どおり。`tsc --noEmit --listFilesOnly` が対象0件。なお `npm run build` は `tsc -b` を通すので、ビルド時には型チェックが効いている
- 14.2-3：記述どおり。src に sessionStorage の利用がない
- 14.3：記述どおり。App.tsx が開発/本番を区別せず `?seed=demo` で seedDemo を呼ぶ
- 8.4 の前提も記述どおり。recordDone は既存の done 記録に量を加算し、recordDone/recordMissed は assertDateInRange で4日以上前を拒否する
- 2章の前提も記述どおり。vite.config.ts の test に include がないので、このままだと bridge/tests も拾われる
- 14章にない差分：.github/workflows/deploy.yml が `node-version: 20`（サポート終了済み）でビルドしている

### 道具
- Node 26.13.0 / npm 10.9.0（JUDGE_SPEC 6.1 の「20.18.0」は古い。26 は現行の LTS 系）
- Visual Studio Build Tools は **2026（v18.12、MSVC 14.52.37025、Windows SDK 10.0.26100）**。仕様の 2022 ではない
- CMake 4.3.1-msvc1、vcpkg 2026-09-26、Ninja は Build Tools 同梱分だけがある。PATH 上にはなく、VCPKG_ROOT も未設定
- Tailscale は未インストール
- GPU：RTX 3060 Ti 8GB、ドライバ 610.88

### Ollama
- 版 0.40.18。qwen3.5:9b（Q4_K_M、9.0B、6.6GB）あり。capabilities は completion / vision / tools / thinking
- `ollama ps`：6.4GB、**CPU 12% / GPU 88%**、context 8192。読み込み中の VRAM 使用量は 7.6GB / 8GB（読み込み前は他のアプリで 1.2GB 使用）

### 4.1 のリクエストを実際に送った結果（think:true、format=スキーマ、temperature 0.7、num_ctx 8192、num_predict 4096）
- 一行説明4回（seed 1〜3 は clear になるはずの文、1回は not_clear になるはずの文）：4回とも `message.content` に正しいJSONが入り、期待どおりの verdict。done_reason は stop。thinking は別の欄に入る（中国語で考える回あり）
- 写真3回（テスト用写真1枚、600×400 JPEG、seed 1〜3）：3回とも `message.content` に正しいJSONが入り、not_clear（期待どおり）。done_reason は stop。答えが thinking に入る不具合は出なかった
- format は効いた。7回とも content がそのまま JSON.parse でき、コードブロックも前後の文章もなかった
- 時間：初回だけモデルの読み込みに約8.5秒かかる（文章 15.5秒、写真 12.8秒）。読み込み後は文章 6.7〜12.3秒、写真 4.6〜6.4秒。生成は約57〜58トークン/秒、eval_count は 193〜693
- 1回75秒を大きく下回るので、4B 版への切り替えは不要と判断
- 気づいた点：条件「ゴミが存在していない、衣類はよい」を、モデルが「衣類の状態が良いこと」と読んだ回があった（thinking と reason に「汚れた衣類」が出る）。判定はゴミだけで決まり正しかったが、条件文の書き方で結果が変わり得る

## AI審判 M0.5 土台の修正（2026-12-25）
- 14.2-3 の前提「redirect を誰も読んでいない」は不正確だった。index.html のインラインスクリプトが redirect を読み、base を付けずに `/habits` へ replaceState していた（basename を入れると画面が空になる）。このスクリプトを消し、`src/restoreRedirect.ts` を main.tsx の描画前に呼ぶ形にまとめた。読み取りが2か所にあると、先に動く index.html 側が値を消してしまうため
- restoreRedirect は storage と history を引数で受け取る純粋な形にし、テスト5件を足した（全体で 70件）。新しい機能ではなく、14.2-3 の修正を確かめるためのテスト
- 確認には GitHub Pages を真似たサーバー（存在しないパスに 404.html を返す）とヘッドレス Edge を使った。`vite preview` は存在しないパスに index.html を返すので、404.html の経路を確かめられないため
- 14.3：利用者の判断で案A。`?seed=demo` を import.meta.env.DEV の時だけ動かす（元の SPEC.md M4 の「開発時のみ有効」にそろえる）。本番ビルドに seedDemo のチャンクと `seed=demo` の文字列が残らないことを確認
