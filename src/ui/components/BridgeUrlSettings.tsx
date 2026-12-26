// 設定画面: GitHub Pages などから AI審判を使う時の、PC(bridge)のアドレス
import { useState } from "react";
import { fetchHealth } from "../../judge/api";
import {
  BridgeUrlError,
  getBridgeUrl,
  normalizeBridgeUrl,
  setBridgeUrl,
} from "../../judge/bridgeUrl";
import Button from "./Button";

type CheckState = "idle" | "checking" | "ok" | "ng";

export default function BridgeUrlSettings() {
  const [saved, setSaved] = useState<string | undefined>(() => getBridgeUrl());
  const [value, setValue] = useState(saved ?? "");
  const [error, setError] = useState<string | undefined>();
  const [check, setCheck] = useState<CheckState>("idle");
  const [model, setModel] = useState<string | undefined>();

  const save = () => {
    try {
      const url = value.trim() === "" ? undefined : normalizeBridgeUrl(value);
      setBridgeUrl(url);
      setSaved(url);
      setValue(url ?? "");
      setError(undefined);
      setCheck("idle");
    } catch (e) {
      setError(e instanceof BridgeUrlError ? e.message : "保存できませんでした");
    }
  };

  const clear = () => {
    setBridgeUrl(undefined);
    setSaved(undefined);
    setValue("");
    setError(undefined);
    setCheck("idle");
  };

  // 実際につないでみる。Chrome ではここで「ローカルネットワークへのアクセス」の許可を聞かれることがある
  const tryConnect = async () => {
    if (!saved) return;
    setCheck("checking");
    const health = await fetchHealth(fetch, `${saved}/api`);
    setModel(health?.model);
    setCheck(health ? "ok" : "ng");
  };

  return (
    <div>
      <h2 className="mb-1 text-label">
        AI審判(PCのアドレス)
      </h2>
      <p className="mb-2 text-caption text-text-2">
        この画面を GitHub Pages から開いている時に、Tailscale 経由で PC
        の AI に確認してもらうためのアドレスです。PC から開いている時は入れなくても使えます。
      </p>
      <label
        htmlFor="bridge-url"
        className="mb-1 block text-sm"
      >
        PCのアドレス
      </label>
      <input
        id="bridge-url"
        type="url"
        inputMode="url"
        autoCapitalize="off"
        autoCorrect="off"
        value={value}
        onChange={(e) => setValue(e.target.value)}
        placeholder="https://my-pc.tailXXXX.ts.net"
        className="field"
      />
      {error && (
        <p role="alert" className="mt-1 text-sm text-danger">
          {error}
        </p>
      )}
      <div className="mt-2 flex flex-wrap gap-2">
        <Button size="sm" onClick={save}>
          保存
        </Button>
        {saved && (
          <>
            <Button size="sm" variant="secondary" onClick={() => void tryConnect()}>
              つながるか確かめる
            </Button>
            <Button size="sm" variant="ghost" onClick={clear}>
              消す
            </Button>
          </>
        )}
      </div>
      {check === "checking" && (
        <p className="mt-2 text-sm text-text-2">確かめています…</p>
      )}
      {check === "ok" && (
        <p className="mt-2 text-sm text-primary">
          つながりました{model ? `(モデル: ${model})` : ""}
        </p>
      )}
      {check === "ng" && (
        <p className="mt-2 text-sm text-danger">
          つながりませんでした。PC の電源、bridge、Tailscale
          が動いているか確かめてください。ブラウザに「ローカルネットワーク上の機器へのアクセス」を聞かれたら、許可してください
        </p>
      )}
    </div>
  );
}
