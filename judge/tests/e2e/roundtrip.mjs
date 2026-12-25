// judge.exe を実際に起動し、日本語が UTF-8 のまま往復することを確かめる(7.4)。
// 本物の Ollama の代わりに、受け取った内容を答えに入れて返す偽のサーバーを立てる。
// 使い方: node roundtrip.mjs <judge.exe のパス>
import { spawn } from "node:child_process";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";

const judgeExe = process.argv[2];
const criterion = "床に物が落ちていない「テスト」🧹";
const selfImage = "部屋をすぐ使える状態に保てる人";
const evidenceText = "掃除機をかけ、本棚に本を戻した。";
const received = [];
let failures = 0;

function check(ok, label) {
  console.log(`${ok ? "ok  " : "FAIL"} ${label}`);
  if (!ok) failures++;
}

// 偽の Ollama: 判定には user の1行目を reason に入れて返す
const server = createServer((req, res) => {
  const chunks = [];
  req.on("data", (c) => chunks.push(c));
  req.on("end", () => {
    const raw = Buffer.concat(chunks);
    const body = JSON.parse(raw.toString("utf8"));
    received.push({ raw, body });
    const user = body.messages[1].content;
    const isReflection = "reflection" in body.format.properties;
    const answer = isReflection
      ? { reflection: `${selfImage}に近づきました。` }
      : { observation: user, verdict: "clear", reason: user.split("\n")[0] };
    res.writeHead(200, { "content-type": "application/json; charset=utf-8" });
    res.end(JSON.stringify({ message: { role: "assistant", content: JSON.stringify(answer), thinking: "" }, done: true, done_reason: "stop" }));
  });
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const baseUrl = `http://127.0.0.1:${server.address().port}`;

function runJudge(input) {
  return new Promise((resolve) => {
    const child = spawn(judgeExe, [], { shell: false });
    // 止まったままにならないよう、60秒で強制終了する
    const timer = setTimeout(() => child.kill(), 60_000);
    const out = [];
    const err = [];
    child.stdout.on("data", (c) => out.push(c));
    child.stderr.on("data", (c) => err.push(c));
    child.on("close", (code) => clearTimeout(timer) || resolve({ code, stdout: Buffer.concat(out).toString("utf8"), stderr: Buffer.concat(err).toString("utf8") }));
    child.stdin.end(Buffer.from(JSON.stringify(input), "utf8"));
  });
}

function baseInput(evidence) {
  return {
    schema_version: 1,
    evidence,
    criterion,
    self_image: selfImage,
    temperature: 0.7,
    votes: 1,
    ollama: { base_url: baseUrl, model: "qwen3.5:9b", timeout_seconds: 30 },
  };
}

function checkCommon(name, result) {
  check(result.code === 0, `${name}: 終了コード0 (実際 ${result.code}, stderr: ${result.stderr.trim()})`);
  const lines = result.stdout.split("\n").filter((l) => l.length > 0);
  check(lines.length === 1 && result.stdout.endsWith("\n"), `${name}: 標準出力は JSON 1行`);
  const out = JSON.parse(lines[0]);
  check(out.ok === true && out.verdict === "clear", `${name}: ok と verdict`);
  check(out.reason === `クリア条件: ${criterion}`, `${name}: 日本語と絵文字が reason で往復する`);
  check(out.reflection === `${selfImage}に近づきました。`, `${name}: 日本語が reflection で往復する`);
  check(!result.stderr.includes(criterion) && !result.stderr.includes(selfImage) && !result.stderr.includes(evidenceText), `${name}: ログに条件・自分像・説明が出ない`);
  return out;
}

const work = mkdtempSync(join(tmpdir(), "judge-e2e-"));
try {
  // 一行説明
  received.length = 0;
  const text = await runJudge(baseInput({ kind: "text", text: evidenceText }));
  checkCommon("text", text);
  // 生のバイト列に、\u エスケープではない UTF-8 のまま日本語が入っている
  check(received[0].raw.includes(Buffer.from(evidenceText, "utf8")) && received[0].raw.includes(Buffer.from(criterion, "utf8")), "text: Ollama に届いた本文の日本語が UTF-8 のまま");
  check(received[0].body.messages[1].content.includes(`<evidence>\n${evidenceText}\n</evidence>`), "text: 証拠が <evidence> で囲まれて届く");
  check(!received[0].raw.includes(Buffer.from(selfImage, "utf8")), "text: 判定リクエストに自分像が入らない");

  // 日本語を含むパスの写真
  received.length = 0;
  const dir = join(work, "写真フォルダ");
  mkdirSync(dir);
  const photo = join(dir, "部屋.jpg");
  const bytes = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46]);
  writeFileSync(photo, bytes);
  const photoResult = await runJudge(baseInput({ kind: "photo", image_path: photo }));
  checkCommon("photo", photoResult);
  check(received[0].body.messages[1].images?.[0] === bytes.toString("base64"), "photo: 日本語パスの写真を読み、Base64 で送る");

  // 不正な入力は終了コード2と JSON 1行
  const bad = await runJudge({ ...baseInput({ kind: "text", text: evidenceText }), votes: 2 });
  const badOut = JSON.parse(bad.stdout.trim());
  check(bad.code === 2 && badOut.ok === false && badOut.error.code === "invalid_input", "invalid: 終了コード2と invalid_input");
} finally {
  server.close();
  rmSync(work, { recursive: true, force: true });
}

console.log(failures === 0 ? "e2e: すべて成功" : `e2e: ${failures} 件失敗`);
process.exit(failures === 0 ? 0 : 1);
