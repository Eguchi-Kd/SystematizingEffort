// bridge の設定(JUDGE_SPEC 6.1, 6.2)。設定ファイルはコミットしない(bridge/config.local.json は .gitignore 対象)
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { z } from "zod";

export interface BridgeConfig {
  /** 待ち受けるポート。待ち受けるのは 127.0.0.1 だけ */
  port: number;
  /** Ollama の接続先。127.0.0.1 か localhost だけ(写真が外に送られるのを防ぐため) */
  ollamaBaseUrl: string;
  model: string;
  /** Host と Origin で許可する Tailscale のホスト名(例: my-pc.example.ts.net)。なければ空 */
  tailscaleHosts: string[];
  /**
   * 画面を別のサイト(GitHub Pages など)に置いて使う時に、/api の呼び出しを許すサイトの起点。
   * 例: https://me.github.io。なければ空(bridge から開いた画面だけが使える)
   */
  webOrigins: string[];
  /** 状態と写真を置くフォルダ */
  dataDir: string;
  /** 既存アプリのビルド結果(dist)。/SystematizingEffort/ で配信する */
  distDir: string;
}

export class ConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ConfigError";
  }
}

const LOCAL_OLLAMA_HOSTS = new Set(["127.0.0.1", "localhost"]);

const fileSchema = z
  .object({
    port: z.number().int().min(1).max(65535).optional(),
    ollamaBaseUrl: z.string().optional(),
    model: z.string().trim().min(1).max(100).optional(),
    tailscaleHosts: z.array(z.string().trim().toLowerCase().min(1).max(253)).optional(),
    webOrigins: z.array(z.string().max(300)).optional(),
    dataDir: z.string().min(1).optional(),
    distDir: z.string().min(1).optional(),
  })
  .strict();

/** Ollama の接続先が手元のPCかを確かめる。違えば ConfigError */
export function checkOllamaBaseUrl(value: string): string {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new ConfigError(`ollamaBaseUrl が URL ではありません: ${value}`);
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new ConfigError("ollamaBaseUrl は http か https にしてください");
  }
  if (!LOCAL_OLLAMA_HOSTS.has(url.hostname) || url.username !== "" || url.password !== "") {
    throw new ConfigError(
      `ollamaBaseUrl は 127.0.0.1 か localhost だけ使えます(写真を外に送らないため): ${url.hostname}`,
    );
  }
  if (url.pathname !== "/" || url.search !== "" || url.hash !== "") {
    throw new ConfigError("ollamaBaseUrl にはパスを付けないでください(例: http://127.0.0.1:11434)");
  }
  return url.origin;
}

/** 呼び出しを許すサイトの起点を確かめる。https で、パスや利用者名がないこと。違えば ConfigError */
export function checkWebOrigin(value: string): string {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new ConfigError(`webOrigins に URL でない値があります: ${value}`);
  }
  if (url.protocol !== "https:") throw new ConfigError(`webOrigins は https だけ使えます: ${value}`);
  if (url.username !== "" || url.password !== "" || url.search !== "" || url.hash !== "" || (url.pathname !== "/" && url.pathname !== "")) {
    throw new ConfigError(`webOrigins にはパスを付けないでください(例: https://me.github.io): ${value}`);
  }
  if (value.replace(/\/$/, "").toLowerCase() !== url.origin) {
    throw new ConfigError(`webOrigins はサイトの起点だけを書いてください(例: https://me.github.io): ${value}`);
  }
  return url.origin;
}

/**
 * 設定を読む。ファイルがなければ初期値を使う。相対パスは baseDir(bridge フォルダ)から解決する。
 * 不正な値があれば ConfigError を投げ、起動させない
 */
export function loadConfig(baseDir: string, file = path.join(baseDir, "config.local.json")): BridgeConfig {
  let raw: unknown = {};
  if (existsSync(file)) {
    try {
      raw = JSON.parse(readFileSync(file, "utf8"));
    } catch {
      throw new ConfigError(`設定ファイルを JSON として読めません: ${file}`);
    }
  }
  const parsed = fileSchema.safeParse(raw);
  if (!parsed.success) {
    const where = parsed.error.issues.map((i) => i.path.join(".") || "(全体)").join(", ");
    throw new ConfigError(`設定ファイルの値が正しくありません: ${where}`);
  }
  const c = parsed.data;
  return {
    port: c.port ?? 8787,
    ollamaBaseUrl: checkOllamaBaseUrl(c.ollamaBaseUrl ?? "http://127.0.0.1:11434"),
    model: c.model ?? "qwen3.5:9b",
    tailscaleHosts: c.tailscaleHosts ?? [],
    webOrigins: (c.webOrigins ?? []).map(checkWebOrigin),
    dataDir: path.resolve(baseDir, c.dataDir ?? "data"),
    distDir: path.resolve(baseDir, c.distDir ?? "../dist"),
  };
}
