// bridge の起動(JUDGE_SPEC 6章)。127.0.0.1 だけで待ち受ける
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createOllamaClient } from "./judge/ollama.js";
import { runJudge } from "./judge/runJudge.js";
import { buildApp } from "./server/app.js";
import { ConfigError, loadConfig } from "./server/config.js";
import { createHealthCheck } from "./server/health.js";
import { JobQueue } from "./server/queue.js";
import { JobStore } from "./server/store.js";

const LISTEN_HOST = "127.0.0.1";
/** 古い記録の掃除の間隔 */
const CLEANUP_INTERVAL_MS = 60 * 60 * 1000;

// dist/index.js から見た bridge フォルダ
const bridgeDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

async function main(): Promise<void> {
  const config = loadConfig(bridgeDir);
  const store = new JobStore(config.dataDir);
  await store.init();

  const client = createOllamaClient({ baseUrl: config.ollamaBaseUrl });
  // ログには仕事の id と状態だけを書く。写真の中身、一行説明、自分像は書かない(6.3)
  const log = {
    info: (m: string) => console.log(`[bridge] ${m}`),
    error: (m: string) => console.error(`[bridge] ${m}`),
  };
  const queue = new JobQueue({
    store,
    judge: (input) => runJudge(input, client, { model: config.model }),
    logger: log,
  });
  await queue.recover();
  const timer = setInterval(() => {
    queue.removeExpired().catch(() => log.error("古い記録の掃除に失敗"));
    queue.removeOrphanImages().catch(() => log.error("写真の掃除に失敗"));
  }, CLEANUP_INTERVAL_MS);
  timer.unref();

  const app = await buildApp({
    store,
    queue,
    health: createHealthCheck(config.ollamaBaseUrl, config.model),
    tailscaleHosts: config.tailscaleHosts,
    webOrigins: config.webOrigins,
    distDir: config.distDir,
    logger: { level: "warn" },
  });
  await app.listen({ host: LISTEN_HOST, port: config.port });
  log.info(`http://${LISTEN_HOST}:${config.port}/SystematizingEffort/ で待ち受けています(Ollama: ${config.ollamaBaseUrl}, モデル: ${config.model})`);
}

main().catch((error: unknown) => {
  if (error instanceof ConfigError) {
    console.error(`[bridge] 設定が正しくないので起動しません: ${error.message}`);
  } else {
    console.error("[bridge] 起動に失敗しました", error instanceof Error ? error.message : error);
  }
  process.exit(1);
});
