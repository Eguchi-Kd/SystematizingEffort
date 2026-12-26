// 判定精度の計測(JUDGE_SPEC 10章)の入口。中身は bridge/src/eval/main.ts。
// 使い方(bridge フォルダで): npm run eval
//   設定を絞る: npm run eval -- --settings=t0-v1   同じ写真を測る回数: npm run eval -- --repeats=1
import { main } from "../bridge/dist/eval/main.js";

await main(process.argv.slice(2));
