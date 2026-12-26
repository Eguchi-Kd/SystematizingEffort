import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router";
import { useLiveQuery } from "dexie-react-hooks";
import { db } from "../../db/db";
import { deleteHabit, saveHabit, setHabitStatus } from "../../db/repo";
import { joinCue, splitCue, type CueSuffix } from "../../domain/cue";
import { HABIT_EXAMPLES as EX } from "../../domain/formatIntention";
import { habitFormErrors, hasErrors } from "../../domain/habitForm";
import type { Habit } from "../../domain/types";
import BottomSheet from "../components/BottomSheet";
import Button from "../components/Button";
import CueField from "../components/CueField";
import FieldLabel from "../components/FieldLabel";
import IntentionPreview from "../components/IntentionPreview";
import TextField from "../components/TextField";
import JudgeSettings from "../components/JudgeSettings";
import { judgeConfigForSave } from "../../judge/config";

const DAY_LABELS = ["日", "月", "火", "水", "木", "金", "土"];

export default function HabitEditPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const habit = useLiveQuery(() => (id ? db.habits.get(id) : undefined), [id]);
  const [form, setForm] = useState<Habit | null>(null);
  // きっかけは「名詞＋の後/の前」で入れる。保存する時に1つの文字列に戻す
  const [cue, setCue] = useState<{ base: string; suffix: CueSuffix }>({ base: "", suffix: "の後" });
  const [deleteOpen, setDeleteOpen] = useState(false);
  // 足りないまま「保存する」を押した後だけ、項目の見出しの隣に理由を出す
  const [showErrors, setShowErrors] = useState(false);

  useEffect(() => {
    if (habit && !form) {
      setForm({ ...habit });
      setCue(splitCue(habit.schedule.cue));
    }
  }, [habit, form]);

  if (!form) {
    return (
      <div className="p-4 pb-24">
        <p className="text-text-2">読み込み中...</p>
      </div>
    );
  }

  const set = <K extends keyof Habit>(key: K, val: Habit[K]) =>
    setForm((prev) => (prev ? { ...prev, [key]: val } : prev));

  const toggleDay = (day: number) => {
    const days = form.schedule.days.includes(day)
      ? form.schedule.days.filter((d) => d !== day)
      : [...form.schedule.days, day].sort((a, b) => a - b);
    setForm((prev) =>
      prev ? { ...prev, schedule: { ...prev.schedule, days } } : prev,
    );
  };

  // 作成画面と同じ決まりで確かめる(タイプごとの必須項目は、今まで通り編集では求めない)
  const allErrors = habitFormErrors(
    {
      kind: form.kind,
      name: form.name,
      replacesText: form.replacesText ?? "",
      purpose: form.purpose,
      unit: form.unit,
      amount: form.amount > 0 ? String(form.amount) : "",
      minAmount: form.minAmount > 0 ? String(form.minAmount) : "",
      days: form.schedule.days,
      time: form.schedule.time ?? "",
      cueBase: cue.base,
      cueSuffix: cue.suffix,
      place: form.place,
      how: form.how,
      commitmentNote: form.commitmentNote ?? "",
      funNote: form.funNote ?? "",
    },
    undefined,
    form.judge,
  );
  const errors = showErrors ? allErrors : {};

  const handleSave = async () => {
    if (hasErrors(allErrors)) {
      setShowErrors(true);
      return;
    }
    const joined = joinCue(cue.base, cue.suffix);
    await saveHabit(
      {
        ...form,
        schedule: { ...form.schedule, cue: joined || undefined },
        judge: judgeConfigForSave(form.judge),
      },
      db,
    );
    navigate(-1);
  };

  const handleStatus = async (status: "graduated" | "ended" | "active") => {
    await setHabitStatus(form.id, status, undefined, db);
    navigate("/habits");
  };

  const handleDelete = async () => {
    await deleteHabit(form.id, db);
    navigate("/habits");
  };

  return (
    <div className="flex min-h-screen flex-col p-4 pb-24">
      <div className="mb-4 flex items-center justify-between">
        <button
          onClick={() => navigate(-1)}
          className="text-primary"
        >
          戻る
        </button>
        <h1 className="text-h1">習慣を編集</h1>
        <div className="w-10" />
      </div>

      <div className="space-y-4">
        <TextField
          label="何を"
          value={form.name}
          onChange={(e) => set("name", e.target.value)}
          placeholder={`例: ${EX.name}`}
          maxLength={40}
          suffix="を"
          error={errors.name}
        />

        {form.kind === "replace" && (
          <TextField
            label="やめたいこと"
            value={form.replacesText ?? ""}
            onChange={(e) => set("replacesText", e.target.value)}
            placeholder={`例: ${EX.replacesText}`}
            suffix="の代わりに"
            error={errors.replacesText}
          />
        )}

        <TextField
          label="目的（任意）"
          value={form.purpose}
          onChange={(e) => set("purpose", e.target.value)}
          placeholder="例: 健康維持のため"
          maxLength={200}
        />

        <div className="flex gap-3">
          <TextField
            className="flex-1"
            label="1回の量"
            type="number"
            value={form.amount || ""}
            onChange={(e) => set("amount", Number(e.target.value) || 0)}
            placeholder={`例: ${EX.amount}`}
            min="1"
            error={errors.amount}
          />
          <TextField
            className="flex-1"
            label="単位"
            value={form.unit}
            onChange={(e) => set("unit", e.target.value)}
            placeholder={`例: ${EX.unit}`}
            maxLength={10}
            error={errors.unit}
          />
        </div>

        <TextField
          label="絶対にできる量"
          type="number"
          value={form.minAmount || ""}
          onChange={(e) => set("minAmount", Number(e.target.value) || 0)}
          placeholder="例: 3"
          min="1"
          suffix={form.unit.trim() || undefined}
          error={errors.minAmount}
        />

        <div>
          <FieldLabel as="p" error={errors.days}>
            曜日
          </FieldLabel>
          <div className="flex gap-1">
            {DAY_LABELS.map((label, i) => (
              <button
                key={i}
                onClick={() => toggleDay(i)}
                className={`min-h-12 flex-1 rounded-2xl border-2 border-b-4 text-label ${
                  form.schedule.days.includes(i)
                    ? "border-primary-edge bg-primary text-white"
                    : "border-border bg-surface"
                }`}
                aria-pressed={form.schedule.days.includes(i)}
                aria-label={`${label}曜日`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <TextField
          label="時刻"
          type="time"
          value={form.schedule.time ?? ""}
          onChange={(e) =>
            setForm((prev) =>
              prev
                ? {
                    ...prev,
                    schedule: {
                      ...prev.schedule,
                      time: e.target.value || undefined,
                    },
                  }
                : prev,
            )
          }
          error={errors.time}
        />

        <CueField
          base={cue.base}
          suffix={cue.suffix}
          onChange={(base, suffix) => setCue({ base, suffix })}
          error={errors.cue}
        />

        <TextField
          label="場所"
          value={form.place}
          onChange={(e) => set("place", e.target.value)}
          placeholder={`例: ${EX.place}`}
          maxLength={40}
          suffix="で"
          error={errors.place}
        />

        <TextField
          label="どんなふうに（任意）"
          value={form.how}
          onChange={(e) => set("how", e.target.value)}
          placeholder={`例: ${EX.how}`}
          maxLength={80}
        />

        <IntentionPreview
          draft={{
            replacesText: form.kind === "replace" ? (form.replacesText ?? "") : undefined,
            days: form.schedule.days,
            time: form.schedule.time,
            cue: joinCue(cue.base, cue.suffix),
            place: form.place,
            how: form.how,
            name: form.name,
            amount: form.amount,
            unit: form.unit,
          }}
        />

        <TextField
          label="環境設計メモ（任意）"
          value={form.commitmentNote ?? ""}
          onChange={(e) => set("commitmentNote", e.target.value || undefined)}
          placeholder="例: スマホを別室に置く"
        />

        <TextField
          label="楽しくする工夫（任意）"
          value={form.funNote ?? ""}
          onChange={(e) => set("funNote", e.target.value || undefined)}
          placeholder="例: 好きな音楽を聴きながらやる"
        />

        <JudgeSettings
          value={form.judge}
          onChange={(judge) => set("judge", judge)}
          errors={errors}
        />

        <Button
          size="lg"
          className="w-full"
          onClick={handleSave}
        >
          保存する
        </Button>

        <div className="border-t-2 border-border pt-4">
          {form.status === "active" ? (
            <div className="space-y-2">
              <Button
                variant="secondary"
                size="md"
                className="w-full"
                onClick={() => handleStatus("graduated")}
              >
                定着済みにする
              </Button>
              <Button
                variant="secondary"
                size="md"
                className="w-full"
                onClick={() => handleStatus("ended")}
              >
                終了する
              </Button>
            </div>
          ) : (
            <Button
              variant="secondary"
              size="md"
              className="w-full"
              onClick={() => handleStatus("active")}
            >
              再開する
            </Button>
          )}
          <Button
            variant="danger"
            size="md"
            className="mt-6 w-full"
            onClick={() => setDeleteOpen(true)}
          >
            この習慣を削除
          </Button>
          <p className="mt-1 text-caption text-text-2">
            記録を残したい時は、削除ではなく「終了する」を使います
          </p>
        </div>

        <BottomSheet open={deleteOpen} onClose={() => setDeleteOpen(false)} title="この習慣を削除しますか?">
          <p className="mb-4 text-sm">
            「{form.name}」と、その記録・週次チェック・AIの確認の結果がすべて消えます。元に戻せません。
          </p>
          <div className="space-y-2">
            <Button variant="danger" size="lg" block onClick={handleDelete}>
              削除する
            </Button>
            <Button variant="secondary" size="lg" block onClick={() => setDeleteOpen(false)}>
              やめる
            </Button>
          </div>
        </BottomSheet>
      </div>
    </div>
  );
}
