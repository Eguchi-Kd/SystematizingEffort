# 努力の仕組み化

習慣を続けるための記録アプリ(PWA)。公開版は GitHub Pages で動き、データはブラウザの中だけに保存されます。

## AI審判(任意)

習慣ごとに「クリア条件」と「なりたい自分」を登録すると、写真か一行説明を、自分のPCで動くAI(Ollama)が確かめます。
写真や文章をインターネット上のサービスには送りません。AI審判を使わない習慣は、今まで通り「やった」を押すだけです。

### 必要なもの

- Windows 11 の PC(判定はこの PC で行います)
- Node.js(22 以上)
- [Ollama](https://ollama.com/) と、モデル `qwen3.5:9b`(`ollama pull qwen3.5:9b`)

**PC の電源が切れている時や、スリープ中は判定できません。** 提出した内容は、PC が動いている時に確かめられます。

### かんたん起動(おすすめ)

リポジトリの直下にある `start-bridge.cmd` をダブルクリックします。次を順番に行い、最後にブラウザでアプリを開きます。

1. Ollama が止まっていれば起動する
2. 必要な時だけビルドする(初回と、コードが新しくなった時)
3. `bridge/config.local.json` に Tailscale のホスト名があれば、Tailscale Serve が設定されているか確かめる
4. bridge を起動し、PC とスマホのアドレスを表示する

開いた黒いウィンドウを閉じると bridge は止まります(Ollama と Tailscale Serve は動いたまま)。bridge がすでに動いている時は、ブラウザを開くだけです。
デスクトップから起動したい時は、`start-bridge.cmd` を右クリックして「ショートカットの作成」を選び、できたショートカットをデスクトップに移します。

### 起動のしかた(手で行う場合)

```powershell
# アプリ本体をビルドする(リポジトリのルートで)
npm install
npm run build

# bridge をビルドして起動する
cd bridge
npm install
npm run build
npm start
```

起動したら、PC のブラウザで `http://127.0.0.1:8787/SystematizingEffort/` を開きます。
bridge は `127.0.0.1` だけで待ち受けます。同じネットワークの他の端末からは開けません。

設定を変える時は、`bridge/config.local.json` を作ります(このファイルはコミットしません)。

```json
{
  "port": 8787,
  "ollamaBaseUrl": "http://127.0.0.1:11434",
  "model": "qwen3.5:9b",
  "tailscaleHosts": [],
  "webOrigins": []
}
```

- `ollamaBaseUrl` は `127.0.0.1` か `localhost` だけ使えます。それ以外を書くと bridge は起動しません(写真を外に送らないため)。
- `webOrigins` には、GitHub Pages など別の場所に置いた画面から AI審判を使う時に、呼び出しを許すサイトを書きます(下の「GitHub Pages 版から AI審判を使う」)。`https://` で始まるサイトの起点だけを書けます。
- 判定の結果は、スマホのアプリが受け取ったらすぐに `bridge/data` から消します。受け取られなかった結果（アプリを開かなかった時など）は、完了から30日で消えます。写真は、判定が終わったらすぐに消します。

### GitHub Pages 版から AI審判を使う(スマホにおすすめ)

ブラウザの中のデータは、開いたアドレスごとに別々です。GitHub Pages 版と、bridge から開いた画面(PC版、Tailscale 版)では記録が分かれます。
スマホでは GitHub Pages 版だけを使い、AI審判のときだけ Tailscale 経由で PC に送る使い方にすると、記録が分かれません。PC が止まっている時は、AI審判を使えないだけで、記録はいつも通りできます。

1. PC の `bridge/config.local.json` に、GitHub Pages のサイトと、PC の Tailscale のホスト名を書く

   ```json
   {
     "tailscaleHosts": ["my-pc.example.ts.net"],
     "webOrigins": ["https://<GitHubのユーザー名>.github.io"]
   }
   ```

2. bridge を起動し、Tailscale Serve で公開する(下の「スマホから使う」の 2〜4)
3. スマホに Tailscale を入れて、PC と同じアカウントでログインする
4. スマホで GitHub Pages 版を開き、「設定」→「AI審判(PCのアドレス)」に `https://〇〇.tailXXXX.ts.net` を入れて「保存」し、「つながるか確かめる」を押す
   - Chrome では「ローカルネットワーク上の機器へのアクセス」を許可するか聞かれます。許可しないと PC に届きません
5. ホームの「AIに確認してもらう」から提出する

- PC のアドレスは、その端末の中だけに保存します。書き出したファイルには入りません
- `webOrigins` に書いたサイト(例: `https://<ユーザー名>.github.io`)に置いた他のページからも、Tailscale につながっている端末からなら bridge を呼べます。知らないページを同じサイトに置かないでください

### GitHub Pages で使っていた記録を移す

PC版(bridge から開いた画面)や Tailscale 版に乗り換える時は、記録を手で移します。自動では同期しません。

1. GitHub Pages の公開版を開き、「設定」→「エクスポート」でファイルを書き出す
2. bridge から開いた画面で、「設定」→「インポート」でそのファイルを読み込む
3. **以後は片方だけを使う。** 両方で記録すると、記録が分かれてしまいます

新しい版で書き出したファイル(AI審判の記録を含む、版2)は、古い版のアプリでは読み込めません。古い版が判定の記録を黙って捨てるのを防ぐためです。

### スマホから使う(Tailscale)

スマホ(Android)のブラウザから、Tailscale 経由で PC の bridge を開きます。自分の Tailscale の端末だけが開けます。

1. PC とスマホの両方に Tailscale を入れ、同じアカウントでログインする
2. PC の bridge の設定 `bridge/config.local.json` に、PC の Tailscale のホスト名を書く(`tailscale status` で分かる。`〇〇.ts.net` の形)

   ```json
   { "tailscaleHosts": ["my-pc.example.ts.net"] }
   ```

3. bridge を起動する(上の「起動のしかた」)
4. PC で、bridge を自分の tailnet だけに公開する(Tailscale 1.106 で確認)

   ```powershell
   & "C:\Program Files\Tailscale\tailscale.exe" serve --bg 8787
   ```

   初めての時は「Serve is not enabled on your tailnet」と、管理画面の URL が出ます。その URL を開いて Serve(と HTTPS 証明書)を有効にし、もう一度実行します。
5. スマホのブラウザで `https://<PCのホスト名>/SystematizingEffort/` を開く。HTTPS で開けることを確かめる(HTTPS でないと、提出やホーム画面への追加が動きません)
   - ホスト名は `〇〇.tailXXXX.ts.net` まで全部入れる。短い名前(`〇〇` だけ)や `100.x.x.x` の IP で開くと、証明書が合わずに `ERR_SSL_PROTOCOL_ERROR` になります
   - `:8787` は付けない(bridge は PC の中だけで待ち受けていて、Serve の 443 番から渡されます)

公開をやめる時は `tailscale serve reset` を実行します。

- `tailscale funnel` は使いません(インターネット全体に公開されるため)
- ルーターのポートは開けません。Ollama を直接公開しません
- bridge の設定にないホスト名から開くと、403 になります

### 画像を作り直す(開発する人向け)

案内役とアイコンの画像(`public/art/`)は、PixelLab の API で作ったドット絵です。アプリの実行中は PixelLab に通信しません。

```powershell
$env:PIXELLAB_TOKEN = "..."               # トークンはファイルに書かない
node scripts/art/generate.mjs --dry-run   # 作る予定だけ表示する
node scripts/art/generate.mjs             # まだない画像だけ作る
node scripts/art/generate.mjs --only tab-home --force   # 1枚だけ作り直す
```

作る画像の一覧と説明文は `scripts/art/manifest.mjs` にあります。作った画像は、周りの透明な余白を切ってから保存します。

### 判定精度の計測

自分で正解を付けた写真で、どの設定が一番よく当たるかを測ります(写真は Git に入りません)。

1. クリア条件ごとにフォルダを作り、写真を置く

   ```
   eval/dataset/
     room/                   ← 条件の名前(英数字)
       condition.json        ← {"criterion": "床に物が落ちていない", "selfImage": "部屋をすぐ使える状態に保てる人"}
       clear/                ← 条件を満たしている写真を10枚(JPEG か PNG)
       not_clear/            ← 満たしていない写真を10枚
   ```

   - 実際に提出する時と同じように撮る(同じ場所・普段の明るさ)。角度や明るさは少しずつ変える
   - 「ほぼできているが少し残っている」のような、迷いそうな写真も入れる
   - スマホの写真は大きいので、計測の前に長い辺を1024px程度に縮めておく(アプリは縮めてから送るため。大きいままだと計測の時に注意が出ます)

2. Ollama を動かした状態で、bridge フォルダで実行する

   ```powershell
   npm run eval
   ```

   「温度0・1票」「温度0.3・3票」「温度0.7・3票」の3つを、同じ写真で3回ずつ測ります(20枚なら180回。2〜3時間かかります)。
   途中で止めても、もう一度実行すると続きから測ります。最初から測り直す時は `eval/results` を消します。

3. 結果は `eval/results/summary.md` に出ます。誤ってクリアにした割合が10%以下で、正解率が80%以上の設定のうち、一番正解率が高いものを初期値にします
