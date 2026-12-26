import { useRef, useState } from "react";
import { Link } from "react-router";
import { useLiveQuery } from "dexie-react-hooks";
import { db } from "../../db/db";
import { exportAll, importAll } from "../../db/repo";
import type { ReasonTag } from "../../domain/types";
import Button from "../components/Button";
import BridgeUrlSettings from "../components/BridgeUrlSettings";
import Card from "../components/Card";
import FieldLabel from "../components/FieldLabel";
import Toggle from "../components/Toggle";

const PERSONA_LABELS: Record<string, string> = {
  regret: "後悔タイプ",
  optimist: "楽観タイプ",
  meaning: "意味タイプ",
  selfblame: "自責タイプ",
  notfun: "楽しくないタイプ",
};

function TagEditor({ tag }: { tag: ReasonTag }) {
  const [editing, setEditing] = useState(false);
  const [label, setLabel] = useState(tag.label);

  const handleSave = async () => {
    if (label.trim().length > 0 && label.trim().length <= 12) {
      await db.reasonTags.update(tag.id, { label: label.trim() });
      setEditing(false);
    }
  };

  const handleToggleArchive = async () => {
    await db.reasonTags.update(tag.id, { archived: !tag.archived });
  };

  if (editing) {
    return (
      <div className="flex items-center gap-2">
        <input
          type="text"
          value={label}
          onChange={(e) => setLabel(e.target.value)}
          maxLength={12}
          className="field flex-1"
          autoFocus
        />
        <Button size="sm" onClick={handleSave}>
          保存
        </Button>
        <Button size="sm" variant="ghost" onClick={() => setEditing(false)}>
          取消
        </Button>
      </div>
    );
  }

  return (
    <div className="flex items-center justify-between">
      <span
        className={`text-label ${tag.archived ? "text-text-2 line-through" : ""}`}
      >
        {tag.label}
      </span>
      <div className="flex gap-1">
        <Button size="sm" variant="ghost" onClick={() => setEditing(true)}>
          名前変更
        </Button>
        <Button size="sm" variant="ghost" onClick={handleToggleArchive}>
          {tag.archived ? "表示する" : "非表示"}
        </Button>
      </div>
    </div>
  );
}

export default function SettingsPage() {
  const settings = useLiveQuery(() => db.settings.get("singleton"));
  const tags = useLiveQuery(() => db.reasonTags.toArray()) ?? [];
  const [newTag, setNewTag] = useState("");
  // 空のまま「追加」を押した後だけ、見出しの隣に理由を出す
  const [tagError, setTagError] = useState<string | undefined>(undefined);
  const [importError, setImportError] = useState<string | null>(null);
  const [importSuccess, setImportSuccess] = useState(false);
  const [storageStatus, setStorageStatus] = useState<boolean | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const handleStreakToggle = async () => {
    if (!settings) return;
    await db.settings.update("singleton", {
      showStreak: !settings.showStreak,
    });
  };

  const handleSoundToggle = async () => {
    if (!settings) return;
    await db.settings.update("singleton", { sound: settings.sound === false });
  };

  const handleHapticsToggle = async () => {
    if (!settings) return;
    await db.settings.update("singleton", { haptics: settings.haptics === false });
  };

  const handleExport = async () => {
    const json = await exportAll(db);
    const today = new Date().toISOString().slice(0, 10).replace(/-/g, "");
    const blob = new Blob([json], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `effort-backup-${today}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportClick = () => {
    fileRef.current?.click();
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setImportError(null);
    setImportSuccess(false);

    const text = await file.text();
    if (!confirm("現在のデータをすべて置き換えます。よろしいですか?")) return;

    const result = await importAll(text, db);
    if (result.success) {
      setImportSuccess(true);
    } else {
      setImportError(result.error ?? "不明なエラー");
    }
    e.target.value = "";
  };

  const handleAddTag = async () => {
    if (newTag.trim().length === 0) {
      setTagError("入力してください");
      return;
    }
    setTagError(undefined);
    if (newTag.trim().length <= 12) {
      await db.reasonTags.add({
        id: crypto.randomUUID(),
        label: newTag.trim(),
        builtIn: false,
        archived: false,
      });
      setNewTag("");
    }
  };

  const checkStorage = async () => {
    if (navigator.storage?.persisted) {
      const persisted = await navigator.storage.persisted();
      setStorageStatus(persisted);
    }
  };

  if (!settings) return null;

  return (
    <div className="flex-1 space-y-4 p-4 pb-24">
      <h1 className="text-h1">設定</h1>

      <Card className="space-y-1">
        <Toggle label="連続日数を表示" checked={settings.showStreak} onChange={handleStreakToggle} />
        <Toggle
          label="記録した時の音"
          checked={settings.sound !== false}
          onChange={handleSoundToggle}
        />
        <Toggle
          label="記録した時の振動"
          description="Android だけ。iPhone と iPad は振動しません"
          checked={settings.haptics !== false}
          onChange={handleHapticsToggle}
        />
      </Card>

      <Card>
        <h2 className="mb-3 text-h2">
          理由タグ
        </h2>
        <div className="space-y-2">
          {tags.map((tag) => (
            <TagEditor key={tag.id} tag={tag} />
          ))}
        </div>
        <div className="mt-3">
          <FieldLabel htmlFor="new-tag" error={tagError}>
            新しいタグ
          </FieldLabel>
        </div>
        <div className="flex gap-2">
          <input
            id="new-tag"
            type="text"
            value={newTag}
            onChange={(e) => {
              setNewTag(e.target.value);
              if (e.target.value.trim()) setTagError(undefined);
            }}
            placeholder="例: 寝不足"
            maxLength={12}
            className="field flex-1"
          />
          <Button
            size="sm"
            onClick={handleAddTag}
          >
            追加
          </Button>
        </div>
      </Card>

      <Card>
        <BridgeUrlSettings />
      </Card>

      <Card>
        <h2 className="mb-3 text-h2">
          データ管理
        </h2>
        <div className="space-y-2">
          <Button
            variant="secondary"
            size="md"
            className="w-full"
            onClick={handleExport}
          >
            エクスポート
          </Button>
          <Button
            variant="secondary"
            size="md"
            className="w-full"
            onClick={handleImportClick}
          >
            インポート
          </Button>
          <input
            ref={fileRef}
            type="file"
            accept=".json"
            onChange={handleImportFile}
            className="hidden"
          />
          {importSuccess && (
            <p role="status" className="text-label text-primary">
              インポートが完了しました
            </p>
          )}
          {importError && (
            <p role="alert" className="text-label text-danger">
              エラー: {importError}
            </p>
          )}
        </div>
      </Card>

      <Card>
        <h2 className="mb-3 text-h2">
          ストレージ
        </h2>
        <Button variant="secondary" size="sm" onClick={checkStorage}>
          永続化の状態を確認
        </Button>
        {storageStatus !== null && (
          <p className="mt-2 text-caption text-text-2">
            {storageStatus ? "永続化されています" : "永続化されていません"}
          </p>
        )}
      </Card>

      <Card>
        <h2 className="mb-2 text-h2">
          タイプ診断
        </h2>
        {settings.persona ? (
          <p className="mb-2 text-caption text-text-2">
            現在のタイプ: {PERSONA_LABELS[settings.persona] ?? settings.persona}
          </p>
        ) : (
          <p className="mb-2 text-caption text-text-2">
            未診断
          </p>
        )}
        <Link to="/onboarding">
          <Button variant="secondary" size="sm">
            診断をやり直す
          </Button>
        </Link>
      </Card>

      <Card>
        <p className="text-caption text-text-2">
          努力の仕組み化 v0.1.0
        </p>
      </Card>
    </div>
  );
}
