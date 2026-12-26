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

## AI審判 M1 judge（2026-12-25）
- ビルドは VS Build Tools 2026 の開発用環境（vcvars64.bat）で、同梱の CMake と Ninja と vcpkg を使う。CMakePresets は debug と release の2つで、ジェネレーターは Ninja。VS のバージョンに依存させないため
- 同梱の vcpkg は builtin-baseline を使えないので、vcpkg.json の中に vcpkg-configuration（microsoft/vcpkg のコミット 93b43be）を書いた。入った版は curl 8.24.0、nlohmann-json 3.12.0、Catch2 3 系
- triplet は既定の x64-windows（動的リンク）。judge.exe の横に libcurl と zlib の DLL が置かれる。M2 で bridge から起動する時は、DLL ごと置いたフォルダの judge.exe を使う
- テスト実行ファイルにだけ UTF-8 のマニフェスト（activeCodePage）を付けた。ctest が日本語のテスト名を cp932 の引数で渡し、名前で選べずに全テストが走っていたため
- parse_input と、出力・エラーの JSON 変換は types.cpp に置いた（5.2 のヘッダー一覧に入力用の場所がないため）。main は変換関数を1回呼ぶだけ
- 入力の上限で仕様にないもの：image_path 1000文字、base_url 200文字、model 100文字、timeout_seconds 1〜3600。temperature が 0 で votes が 1 以外なら invalid_input（Web 側で1に固定する前提。黙って直さない）
- 4.4 の user メッセージは仕様にないので「なりたい自分 / クリア条件 / 判定結果 / 観察された事実」の4行にした。一言のリクエストには seed を付けず、制限時間は判定と同じ timeout_seconds
- libcurl の時間切れのうち、接続前（CONNECT_TIME が0）は ollama_unreachable、接続後は timeout。その他の通信エラーも ollama_unreachable。CURLOPT_NOPROXY "*" と、http/https だけを許す設定を足した（ローカルの Ollama に直接つなぐため）
- 証拠から evidence タグを取り除く処理は、消した結果新しいタグができる場合（`<evid<evidence>ence>`）に備えて、なくなるまで繰り返す
- 練習版で使う NotImplemented 例外は types.hpp に先に置いた。テストを先に失敗させる時の仮の実装にも使った
- 実際の Ollama（release の judge.exe、3票設定）：写真（test.jpg）は not_clear が2票で決まり、全体 92.8秒。一言は空。文章は clear が2票で決まり、全体 79.4秒。どちらも1票は 6.5〜15秒で、残りの約60〜70秒は 4.4 の一言にかかった
- 4.4 の一言の問題（利用者の判断待ち）：「60文字以内」の指示により、思考モードのモデルが1文字ずつ数え続ける。3回中2回が num_predict 4096 に達して空（約71秒）。指示を「短い1文で」にした試しでは3回とも成功したが、13〜60秒かかった。コードは仕様どおりのまま
- 4.4 の一言（利用者の判断で案A＋再試行）：system プロンプトの「日本語1文、60文字以内で」を「日本語の短い1文で」に変えた。答えが空か読めない時だけ、最初の1回を含めて最大3回まで送る（再試行は2回まで）。通信の失敗・HTTP エラー・時間切れでは送り直さない（時間切れは1回で最大300秒かかるため）
- 変更後に実際の Ollama で3回（写真2、文章1）試した結果：3回とも一言は1回目で取れた。全体は 53〜67秒で、そのうち一言が約40〜56秒。文字数の指定をやめたので、60文字を少し超える一言も出る
- M2 への注意：一言を最大3回送るので、最悪の時間は「5票＋一言3回」×300秒＝40分になる。6.3 の「35分で強制終了」では足りないので、M2 で見直す

## AI審判 T0 C++からの切り替え（2026-12-25）
- 既存テストは仕様書の65件ではなく70件。M0.5 で restoreRedirect のテスト5件を足したため（減ったのではなく増えた）
- 古い JUDGE_SPEC.md はどのコミットにも入っていなかったので、cpp-judge（5bb4dd7）には残っていない。T0 手順3の「cpp-judge には古い仕様書が残る」は成り立たない
- PROMPTS.md は利用者の指示でコミットしない（T0 手順3と異なる）。.gitignore にも入れていないので、未追跡のまま残る

## AI審判 M1 judge TypeScript版（2026-12-26）
- bridge の依存：zod 4.6、開発用に typescript 5.8、vitest 3.2、@types/node 24、eslint 9、typescript-eslint 8（ルートと同じ系列にそろえた）。Fastify などは M2 で入れる
- npm audit で vitest 3 系の tinypool に critical の指摘が2件ある（開発時だけ使う道具で、ルートも同じ vitest 3 系）。vitest 5 にすると直るが大きな版上げなので、利用者の判断待ち
- 実行は tsc でビルドした bridge/dist を node で動かす（tsx などは入れない）。module は NodeNext
- ルートの vitest に include（src/** だけ）を足した。足す前に試すと bridge/tests まで拾い、ブラウザ用の設定で8件失敗した
- runJudge は受け取った値を自分でも zod で確かめる（server が確かめた後でも、関数単体で安全にするため）。前後の空白を除いた値をプロンプトに使い、文字数はコードポイント単位で数える
- 温度0で votes が1以外なら invalid_input。Web 側で1に固定する前提で、黙って直さない（C++版と同じ）
- parseVote は、応答が文字列なら JSON として読み、オブジェクトでなければ ollama_http_error。JSON だが message がない・content が文字列でない時は、その票を invalid にする
- OllamaClient：リダイレクト（fetch の redirect: 'error' で失敗する）は ollama_http_error、時間切れ（本文の読み込み中も含む）は timeout、その他の fetch の失敗は ollama_unreachable。エラーの文に、写真・一行説明・自分像を入れない
- 4.4 の user の文は仕様にないので、C++版と同じ「なりたい自分 / クリア条件 / 判定結果 / 観察された事実」の4行にした。一言のリクエストには seed を付けない
- テストを先に書いて 105件中82件が失敗することを確かめてから実装した。input.test.ts の22件は、入力の確認（types.ts）を型と一緒に先に書いたので、最初から通っていた
- 実際の Ollama（文章、3票設定）：clear が2票で決まった（14.3秒、23.4秒）。全体 106.2秒で、残り約68秒は 4.4 の一言にかかり、結果は空だった。一言だけを別に1回送ると 26.2秒で取れた（eval_count 1562）が、思考の中で文字数を数えていた。M1（C++版）で記録した「60文字以内」の問題が、仕様どおりのプロンプトでは今も起きる。利用者の判断待ち
- 4.4 の一言（利用者の判断で変更）：プロンプトの「日本語1文、60文字以内で」を「日本語の短い1文で」に変え、60文字以内かは runJudge が機械的に確かめる（前後の空白を除き、コードポイント単位）。空・読めない・61文字以上の時だけ、最初の1回を含めて最大3回まで送る。通信の失敗・HTTP エラー・時間切れでは送り直さない。3回とも取れなければ空文字で、判定は成功のまま
- 変更後の実際の Ollama（3票設定、条件「床に物が落ちていない」）：写真（test.jpg、散らかった部屋）は not_clear が2票（5.3秒、5.8秒）で決まり、一言あり、全体 55.4秒。文章は clear が2票（5.8秒、23.5秒）で決まり、一言あり、全体 72.6秒。どちらも全体の半分以上は一言にかかっている
- M2 への注意：最悪の時間は「5票＋一言3回」×120秒＝16分。6.3 の「1件は最長で約12分」から変わる
- vitest の版上げを試そうとしたが、この PC の npm 10.9.0 で `npm install vitest@4.1.12` が「Cannot read properties of null (reading 'edgesOut')」で失敗し、試せなかった（リポジトリの外のコピーで試した）
- vitest（利用者の判断で bridge だけ上げる）：bridge を vitest 4.1.12 にした。npm audit の指摘は0件。4.1.12 は tinypool を使わず、@vitest/mocker も修正済みの版。ルートは公開サイトのビルドに関わるので vitest 3 のまま（別の作業で扱う）
- npm 10.9.0 は、vitest 4 の任意の peer 依存（vite の devtools 系 → vitest@* → @vitest/browser-playwright@5）をたどる途中で「reading 'edgesOut'」の TypeError で落ちる。lock を作り直しても、vite を明記しても同じだった。bridge/.npmrc に legacy-peer-deps=true を置いて peer 依存を自動で入れないようにし、必要な peer の vite（^7）は devDependencies に明記した。PC の npm は更新していない

## AI審判 M2 bridge（2026-12-26）
- 依存：fastify 5.12、@fastify/multipart 9.4、@fastify/static 11.0。static は 8 系に high の脆弱性（パストラバーサルなど）があったので 11 系にした。npm audit は0件
- 設定は bridge/config.local.json（コミットしない）。なければ初期値：ポート 8787、Ollama http://127.0.0.1:11434、モデル qwen3.5:9b、data は bridge/data、画面は ../dist。知らない項目や型の違う値があれば起動しない
- Ollama の接続先は、ホスト名が 127.0.0.1 か localhost のときだけ受け付ける（::1 や 0.0.0.0 も拒否）。ユーザー名・パス付き、パス付きの URL も拒否
- Host と Origin はホスト名だけを比べる（ポートは見ない）。Origin がない要求は通す（同じ接続元の GET では付かないことがあるため）。Origin が "null" や URL でなければ 403
- 同じ id の再送は 200 で {id, status} を返す（新しい受付の 202 と分ける）。同時に届いた同じ id は、メモリ上の印で1回だけ登録する
- エラーの応答は {error: code}。invalid_id（UUID でない）、invalid_input、image_unreadable（10MB 超は 413）、forbidden_host / forbidden_origin（403）、not_found（404）、internal（500）
- 仕事の状態ファイルには、判定の入力（自分像・一行説明・条件）を判定が終わるまでだけ置き、終わったら消す。結果（observation、reflection を含む）は30日残る。モデルの出力は証拠の文や自分像の言葉を言い換えることがある（実際の e2e で確認）
- 2回目の中断は errorCode "interrupted"（JudgeError の code 以外の、server 独自の code）
- 実際の e2e（bridge を起動し、文章2件と写真1件を同時に送る）：同時に running になったのは最大1件。3件とも done で、全体 310秒。終了後に写真は0件
- Windows で、書いた直後のファイルの削除・名前の変更が EPERM/EBUSY で失敗することに備え、少し待って最大5回試す。recover のテストが約60回に2回失敗した（原因は未確定。仕事の開始時の保存の失敗で写真が消えた可能性）。テストは判定に入るまで待ち、キューのエラーログも一緒に確かめる形にした。ログには例外の種類と EPERM などの code だけを書く
- 開発中のために、ルートの vite.config.ts に server.proxy（/api → http://127.0.0.1:8787）を足した
- テストは先に書けておらず、実装の後に書いた（JUDGE_SPEC 0章の5と異なる）

## AI審判 M3 Web（2026-12-26）
- API は画面と同じ接続元の `/api` に置く（bridge は /SystematizingEffort/ で画面を、/api で API を出す）。公開版では /api/health に GitHub の HTML が返るので、中身の形（service: "effort-system-bridge"）まで見て「bridge なし」と判断する
- bridge の有無は、アプリを開いた時と、画面が表示に戻った時に確かめる。5秒ごとの確認は、queued / running の判定がある時だけ通信する（公開版で意味のない要求を送り続けないため）
- 送信に失敗した提出は sending のまま errorCode "send_failed" を付け、証拠（写真の Blob や文）はメモリだけに置いて同じ id で再送できるようにした。写真はブラウザの DB に保存しない。開き直した時に sending が残っていて bridge に同じ id がなければ upload_lost。定期の確認では sending を触らない（送信中の提出を、届く前に失敗扱いにしないため）
- queued / running の判定が bridge になければ errorCode "lost"（30日で消えた時など）
- ホームのカードには、今日提出した最新の判定を出す。習慣の詳細には、最新の完了した判定を日付つきで出す
- 写真の縮小は createImageBitmap（imageOrientation: "from-image"）と canvas の toBlob（JPEG 0.85）で行う。読めなければ「この写真は読み込めませんでした。JPEGかPNGで試してください」。jsdom では canvas が動かないので、大きさの計算（fitSize）だけをテストした
- 編集画面で AI審判をオフにした時、条件や自分像が足りない設定は保存しない（judge を残さない）。中身のある設定はオフでも enabled: false で残す。足りない設定を残すと、書き出したファイルを読み込めなくなるため
- 習慣の判定の設定（judgeConfigSchema）は exportSchema.ts に置き、書き出しの確認と編集画面の確認で同じものを使う
- 書き出しの版2は discriminatedUnion で1と2を受け付け、版1は judgements を空にする。知らない版は読み込まない
- applyJudgement で「記録なし」を clear で上書きする時は、reasonTagIds を空にし memo も消す（元の記録は previousLog に丸ごと残す）
- ブラウザでの確認は、bridge（本物の Ollama）とヘッドレス Edge で行った。ヘッドレスでは、しばらくすると document.visibilityState が hidden になり、アプリの定期確認が仕様どおり止まる。確認では Emulation.setFocusEmulationEnabled で表示中を保った
- テストを先に書いて失敗を確かめたのは、データの部分（judgement.test.ts の17件）だけ。通信・同期（sync.test.ts）と画面（Judge.test.tsx）のテストは実装の後に書いた
- README.md を新しく作り、bridge の起動と、GitHub Pages の記録を移す手順（8.6）を書いた。スマホからの接続は M4 で足す

## AI審判 M4 計測の道具とスマホの手順（2026-12-26）
- 計測の集計（bridge/src/eval/metrics.ts）はテストつきの純粋な関数にし、入口は仕様どおり eval/run.ts に置いた。eval/run.ts はビルドした bridge/dist/eval/main.js を呼ぶ（Node 26 は .ts をそのまま動かせる。新しい依存を足さないため）。bridge の `npm run eval` でビルドしてから動かす
- 計測では判定の失敗（error）を不正解に数え、誤ってクリアの割合の分母にも入れる。「結果が変わった割合」は2回以上測った写真だけで数える
- 採用の基準を満たす設定が複数ある時は、正解率の高い方、同じなら中央値の速い方を選ぶ（10章の「差がなければ1票」に合わせる）
- 結果は eval/results/samples.jsonl に1件ずつ追記し、もう一度動かすと続きから測る（全部で2〜3時間かかり、途中で止まることがあるため）
- 計測の写真の長い辺が1024pxを超える時は注意を出す（アプリは縮めてから送るので、条件が本番と違う）。計測の側では縮めない（画像処理の依存を足さないため）
- 入っている Tailscale は 1.106.6。`tailscale serve --bg 8787` は「Serve is not enabled on your tailnet」で止まり、管理画面での有効化が要る。これは利用者が行う
- bridge/config.local.json に PC の Tailscale のホスト名を書いた（Git の対象外）
- metrics のテストは実装と同時に書き、先に失敗するのを確かめていない
- 2026-12-26 スマホからの確認は iPad（Tailscale 経由、HTTPS）で行い、2件の判定（clear と not_clear、各37秒程度）が通った。判定の後、bridge に写真は残らず、仕事の記録に提出の中身（input）はなかった。仕様の想定は Android だが、iPad で代えた
- Tailscale Serve は、正式なホスト名（〇〇.ts.net）以外の名前や IP で開くと TLS の internal error を返し、ブラウザでは ERR_SSL_PROTOCOL_ERROR になる。README に注意を書いた

## 作成画面の AI審判と、計測の先送り（2026-12-26）
- 利用者の依頼で、習慣の作成画面（HabitNewPage）でも AI審判を設定できるようにした。仕様 8.1 の「新規作成の画面は変えない」とは違うが、その理由（4つの手順を増やさない）は守り、4つ目の「確認」の手順に編集画面と同じ JudgeSettings を置いた。初期値はオフで、オフのまま始めた習慣は judge を持たない。オンにして条件か自分像が足りなければ「この内容で始める」を押せない
- 作成画面のテスト2件は、先に書いて失敗するのを確かめてから実装した
- 判定精度の計測（10章、npm run eval）は、利用者の判断で今は行わない。初期値は仕様のまま（温度0.7・3票）。使っていて判定に問題が出た時に、その都度直す。道具は残してある

## かんたん起動（2026-12-26）
- 利用者の依頼で、ダブルクリックで bridge を起動する start-bridge.cmd（入口）と scripts/start-bridge.ps1（中身）を足した。Ollama が止まっていれば起動し、必要な時だけビルドし、Tailscale Serve を確かめ、bridge を起動してブラウザを開く。新しい依存は足していない
- どの Windows にもある Windows PowerShell 5.1 で動くように書いた（?? などの新しい書き方を使わない）。5.1 が日本語を読めるよう、.ps1 は BOM 付き UTF-8 で保存した。.cmd は文字化けを避けて英数字だけにした
- ビルドが必要かは、src などの一番新しい更新時刻と、ビルドの成果物の時刻を比べて決める
- bridge はウィンドウの中で動かし、ウィンドウを閉じると止まるようにした。裏で動き続けて、止め方が分からなくなるのを避けるため
- 確かめたこと: bridge が動いている時に二重に起動しないこと、止まっている時に bridge のビルドと起動、Tailscale Serve の確認ができること。Ollama が止まっている時に起動する流れと、ブラウザが開くところは確かめていない（利用者の Ollama を止めないため、確認では -NoBrowser を使ったため）

## GitHub Pages 版から AI審判を使う（2026-12-26）
- 利用者の依頼（GitHub Pages 版と Tailscale 版の記録を自動で同期し、Tailscale 版が開けない時は GitHub Pages 版に切り替えたい）に対し、案を3つ示し、利用者が「GitHub Pages 版に一本化」を選んだ。同期は作らない。アプリを1つにすれば記録が分かれず、PC が止まっていても AI審判以外は使えるため。仕様 8.5・8.6 の「同じ接続元の /api だけ」「公開版では使えない」を変える
- 作る前に、本物の GitHub Pages のページから Tailscale 経由で呼べるかを試した。Chromium の「ローカルネットワークへのアクセス」の制限で、許可がないと要求が届く前に止まる。許可すれば GET も写真つきの POST も届く。Android の Chrome では利用者が一度許可する必要がある（実機では未確認）
- bridge: config.local.json の webOrigins（https のサイトの起点だけ、完全一致）からは /api だけを受け付け、CORS のヘッダーを付ける。事前確認（OPTIONS）には 204 で答え、Access-Control-Allow-Private-Network も返す。画面（/SystematizingEffort/）は今まで通り許可しない。既定は空
- Web: 設定画面に「AI審判(PCのアドレス)」を足した。アドレスは端末ごとに localStorage に置き、書き出しには入れない（PC のホスト名をファイルに残さないため）。https だけ受け付ける（PC 自身の 127.0.0.1 と localhost は http も可）。ホスト名だけ入れたら https:// を補い、パスは捨てる
- 送り先は、画面と同じ場所に bridge があればそこ、なければ設定したアドレス。同じ場所が bridge でない（HTML が返る）と分かったら、その画面を開いている間は同じ場所を確かめない。つながらなかっただけの時は覚えない（保存した画面から開いた Tailscale 版が、後から動き出した PC を見つけられるように）
- 「Tailscale 版が開けなければ GitHub Pages 版に切り替える」は作らない。画面が読み込めない時はアプリのコードが動かないうえ、切り替えると別の記録が見えて混乱するため
- テスト環境（Node 26 + jsdom）では Node 自身の localStorage が jsdom のものを隠して undefined になるので、test-setup.ts でメモリ上の localStorage を置いた
- 確かめたこと: Edge で本物の GitHub Pages のアドレスのまま新しいアプリを動かし（ブラウザの機能で中身だけ差し替え）、設定→つながるか確かめる→提出→clear→記録への反映まで通った（3回）。GitHub Pages への問い合わせは画面を開くごとに1回になった。スマホの実機と、GitHub Pages に実際に反映した状態は確かめていない
- テストは先に書いて失敗するのを確かめてから実装した（bridge の webOrigins、アドレスの確認、送り先の選び方、設定画面）
## 画面を「一手」寄りに作り直す（2026-12-26）
- 利用者の依頼。以前に作った習慣アプリ「一手」（自分のリポジトリ）の画面の決まりを参考にした。範囲は利用者が選んだ「見た目＋レッスン形式＋ホームの道＋音・振動・案内役」。作業は ui ブランチ
- 引き継いだもの: 色の組み合わせ（青が主）、丸ゴシック優先の文字（外部フォントなし）、押すと沈む立体ボタン、太い下辺のカード、1画面1問の枠（進み具合のバー、下に固定の主ボタン、入力途中で閉じる時の確認）、記録した直後の「記録しました」の帯
- 結果を色で分けない（やった／記録なし、clear／not_clear）。赤は消す操作とエラーの文にだけ使う。グラフは1色
- ホームを「きょうの道」にした（SPEC 7.2 の作りを変える。利用者が選んだ）。並びは SPEC と同じ（理由の入力 → 週次チェック → 今日の習慣 → バックアップ）。まだ済んでいない最初の1つだけ大きく広げる。理由のタグは、次の1つでなくても1タップで残せるように出したままにする。長押しの量入力、追加記録、取り消し、AI審判、過去の記録、予定外の習慣は残した
- 習慣作成・週次チェック・タイプ診断を1画面1問にした。中身の項目と保存の仕方は変えていない。週次チェックとタイプ診断は、選ぶと 0.25 秒後に次の問いへ進む。レッスンの画面では下部タブを隠す（下に固定の主ボタンを隠すため）
- 記録した時に短い音（2音）と振動を出す。Web Audio で作り、外部の音源は使わない。何を記録したかで音を変えない。設定で音と振動を別々に切れる（既定はオン）。設定は書き出しに入れる（古いファイルも読める）
- 案内役「メバエ」を足した。種から芽が2枚出た小さな生き物で、このアプリのために作ったオリジナル。表情は1種類だけで、結果で絵を変えない。案内と空の状態にだけ出し、理由の入力と AI審判の結果には出さない
- 画像（案内役4枚、アイコン12個）は PixelLab の API（v2 create-image-pixflux）で開発時に作り、public/art/ に PNG で置いた。アプリの実行中は PixelLab に通信しない。作り方は scripts/art/（一覧 manifest.mjs、作る generate.mjs、余白を切る trim.mjs）。npm の依存は増やしていない（利用者が lucide-react ではなく PixelLab の画像を選んだ）。トークンは環境変数から読み、ファイルに残さない
- 連続日数の表示は今まで通り残した（一手は表示しない方針だが、このアプリの SPEC にある設定なので）
- 見つけた不具合を直した: 週次チェックで1つ目の習慣を記録すると、2つ目を飛ばして「完了」になっていた（保存で未回答の一覧が縮むのに、位置の番号も進めていた）。答えている習慣を固定するようにした。「定着済みに移しますか?」が別の習慣を指すおそれも同時に直した
- テスト: 音と振動、設定の書き出し、ホームの道、レッスン画面、下部タブを隠すことは先にテストを書いて失敗を確かめてから作った。タイプ診断と週次チェックは今までテストがなかったので、作り直す前に今の動き（点数の付け方、保存、終わり方）のテストを書いた。週次チェックで「定着済み」を勧める流れはテストしていない
- 確かめたこと: Edge のスマホの大きさで、ホーム、習慣作成、週次チェック、一覧、詳細、振り返り、設定、記録した時の帯を見本データで見た。スマホの実機、ダークモード、音と振動が実際に出るかは確かめていない
## AI審判の習慣は AI の判定だけで記録する（2026-12-27）
- 利用者の依頼。AI審判がオンの習慣では、成功したかどうかを必ず AI に判定させ、自分では判定できないようにした。JUDGE_SPEC 8.2「「やった」ボタンは残す」と 8.3「判定後はいつでも「できた」「まだ」に直せる」を変える
- ホーム: AI審判の習慣には「やった」（長押しの量入力を含む）、「取り消す」、「追加で記録」を出さない。代わりに提出ボタンを主な操作にし、次にやる1つなら大きく出す。今日の記録が済んだら提出ボタンは出さない
- 「過去の記録を直す」でも、AI審判の習慣は記録も取り消しもできない（「AIの確認で記録する習慣です」と出す）。AI審判は提出した日の分しか判定しないため、過去の日は記録できない
- 判定の結果から「できた」「まだ」のボタンを外した。以前の版で直した判定（userVerdict）はそのまま扱い、「(自分で直しました)」も出す。repo の setUserVerdict はその確認のテスト用に残した
- 「記録なし」の理由の入力（recordMissed）は残した。やらなかったと自分で認めることは、成功の自己判定ではないため
- PC（bridge）につながらない時は、AI審判の習慣は記録できない。「この習慣はAIの確認で記録します」と、つながらない理由の案内を出す
- 写真の習慣: カードに大きな撮影ボタン（カメラの絵＋「写真を撮って記録」）を出し、押すと直接カメラを開く。撮るとシートが開き、写真の見本・「撮り直す」・「AIに送る」を出す。カメラの絵は外部の素材を使わず SVG で描いた
- テストは先に書いて失敗を確かめてから作った。確かめたこと: npm test（167件）、tsc -b、eslint。ブラウザとスマホの実機での見た目、実機でカメラが開くかは確かめていない
