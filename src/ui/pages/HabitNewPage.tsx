import { useState } from "react";
import { useNavigate } from "react-router";
import { useLiveQuery } from "dexie-react-hooks";
import { toLocalDate } from "../../domain/dates";
import { formatIntention } from "../../domain/formatIntention";
import { smallStartSuggestion } from "../../domain/guards";
import type { Habit, HabitKind, JudgeConfig } from "../../domain/types";
import { saveHabit } from "../../db/repo";
import { db } from "../../db/db";
import Mascot from "../art/Mascot";
import Button from "../components/Button";
import LessonShell from "../components/LessonShell";
import TextField from "../components/TextField";
import JudgeSettings from "../components/JudgeSettings";
import { judgeConfigForSave, judgeConfigValid } from "../../judge/config";

const DAY_LABELS = ["日", "月", "火", "水", "木", "金", "土"];

interface FormData {
  kind: HabitKind;
  name: string;
  replacesText: string;
  purpose: string;
  unit: string;
  amount: string;
  minAmount: string;
  days: number[];
  time: string;
  cue: string;
  place: string;
  how: string;
  commitmentNote: string;
  funNote: string;
}

const initial: FormData = {
  kind: "build",
  name: "",
  replacesText: "",
  purpose: "",
  unit: "",
  amount: "",
  minAmount: "",
  days: [],
  time: "",
  cue: "",
  place: "",
  how: "",
  commitmentNote: "",
  funNote: "",
};

export default function HabitNewPage() {
  const navigate = useNavigate();
  const settings = useLiveQuery(() => db.settings.get("singleton"));
  const persona = settings?.persona;
  const [step, setStep] = useState(1);
  const [form, setForm] = useState<FormData>(initial);
  const [smallStartApplied, setSmallStartApplied] = useState(false);
  // AI審判の設定。手順を増やさないよう、確認の手順で設定する(初期値はオフ)
  const [judge, setJudge] = useState<JudgeConfig | undefined>(undefined);

  const set = <K extends keyof FormData>(key: K, value: FormData[K]) =>
    setForm((prev) => ({ ...prev, [key]: value }));

  const toggleDay = (day: number) =>
    set(
      "days",
      form.days.includes(day)
        ? form.days.filter((d) => d !== day)
        : [...form.days, day].sort((a, b) => a - b),
    );

  const amt = Number(form.amount) || 0;
  const minAmt = Number(form.minAmount) || 0;
  const suggestion = smallStartSuggestion(amt, minAmt, persona);

  const canNext = (): boolean => {
    switch (step) {
      case 1:
        return form.kind === "replace" ? form.replacesText.trim().length > 0 : true;
      case 2: {
        const base =
          form.name.trim().length > 0 &&
          form.name.trim().length <= 40 &&
          form.unit.trim().length > 0 &&
          form.unit.trim().length <= 10 &&
          amt > 0 &&
          minAmt >= 1 &&
          minAmt <= amt;
        if (persona === "meaning" && form.purpose.trim().length === 0)
          return false;
        return base;
      }
      case 3: {
        const base =
          form.days.length > 0 &&
          (form.time.trim().length > 0 || form.cue.trim().length > 0) &&
          form.place.trim().length > 0 &&
          form.place.trim().length <= 40;
        if (persona === "regret" && form.commitmentNote.trim().length === 0)
          return false;
        return base;
      }
      default:
        return true;
    }
  };

  const buildHabit = (): Habit => {
    const today = toLocalDate(new Date());
    const judgeToSave = judgeConfigForSave(judge);
    return {
      id: crypto.randomUUID(),
      kind: form.kind,
      name: form.name.trim(),
      ...(form.kind === "replace" ? { replacesText: form.replacesText.trim() } : {}),
      purpose: form.purpose.trim(),
      unit: form.unit.trim(),
      amount: amt,
      minAmount: minAmt,
      amountChangedOn: today,
      schedule: {
        days: form.days,
        ...(form.time.trim() ? { time: form.time.trim() } : {}),
        ...(form.cue.trim() ? { cue: form.cue.trim() } : {}),
      },
      place: form.place.trim(),
      how: form.how.trim(),
      ...(form.commitmentNote.trim() ? { commitmentNote: form.commitmentNote.trim() } : {}),
      ...(form.funNote.trim() ? { funNote: form.funNote.trim() } : {}),
      ...(judgeToSave ? { judge: judgeToSave } : {}),
      status: "active",
      startedOn: today,
      createdAt: new Date().toISOString(),
    };
  };

  const handleSave = async () => {
    const habit = buildHabit();
    await saveHabit(habit, db);
    navigate("/");
  };

  const TITLES = [
    "どんな習慣をつくりますか?",
    "何を、どれだけやりますか?",
    "いつ、どこでやりますか?",
    "この内容で始めますか?",
  ];
  const dirty =
    form.name.trim() !== "" || form.replacesText.trim() !== "" || form.days.length > 0;

  return (
    <LessonShell
      step={step}
      total={4}
      title={TITLES[step - 1]}
      dirty={dirty}
      onClose={() => navigate(-1)}
      onBack={step > 1 ? () => setStep(step - 1) : undefined}
      primaryLabel={step < 4 ? "次へ" : "この内容で始める"}
      primaryDisabled={step < 4 ? !canNext() : !judgeConfigValid(judge)}
      onPrimary={step < 4 ? () => setStep(step + 1) : handleSave}
      lead={
        step === 1 ? (
          <Mascot pose="wave" says="1画面に1つずつ決めていきます" size={72} />
        ) : step === 4 ? (
          <Mascot pose="read" size={72} />
        ) : undefined
      }
    >
      {step === 1 && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3" role="radiogroup" aria-label="習慣の種類">
            {(
              [
                ["build", "始めたい", "新しい行動を増やす"],
                ["replace", "やめたい", "別の行動に置き換える"],
              ] as const
            ).map(([kind, label, sub]) => (
              <button
                key={kind}
                type="button"
                role="radio"
                aria-checked={form.kind === kind}
                onClick={() => set("kind", kind)}
                className={`flex min-h-28 flex-col items-center justify-center gap-1 rounded-2xl border-2 border-b-4 p-3 ${
                  form.kind === kind ? "border-primary bg-primary-tint" : "border-border bg-surface"
                }`}
              >
                <span className="text-h2">{label}</span>
                <span className="text-caption text-text-2">{sub}</span>
                {form.kind === kind && <span className="text-caption text-primary">✓ 選択中</span>}
              </button>
            ))}
          </div>
          {form.kind === "replace" && (
            <div>
              <TextField
                label="やめたいこと"
                value={form.replacesText}
                onChange={(e) => set("replacesText", e.target.value)}
                placeholder="例: 寝る直前の夕食"
              />
              {form.replacesText.trim() && (
                <p className="mt-2 text-label text-text-2">代わりに何をしますか? 次で決めます</p>
              )}
            </div>
          )}
        </div>
      )}

      {step === 2 && (
        <div className="space-y-4">
          <TextField
            label="行動名"
            value={form.name}
            onChange={(e) => set("name", e.target.value)}
            placeholder="例: ランニング"
            maxLength={40}
          />
          <TextField
            label={`目的${persona === "meaning" ? "" : "（任意）"}`}
            value={form.purpose}
            onChange={(e) => set("purpose", e.target.value)}
            placeholder="例: 健康維持のため"
            maxLength={200}
          />
          <div className="flex gap-3">
            <TextField
              className="flex-1"
              label="単位"
              value={form.unit}
              onChange={(e) => set("unit", e.target.value)}
              placeholder="例: 分"
              maxLength={10}
            />
            <TextField
              className="flex-1"
              label="1回の量"
              type="number"
              value={form.amount}
              onChange={(e) => set("amount", e.target.value)}
              min="1"
            />
          </div>
          <TextField
            label="絶対にできる量"
            type="number"
            value={form.minAmount}
            onChange={(e) => set("minAmount", e.target.value)}
            min="1"
          />
          {suggestion !== null && !smallStartApplied && (
            <div className="card border-primary bg-primary-tint p-4">
              <p className="text-label">
                まず {suggestion}
                {form.unit.trim()} から始めませんか?
              </p>
              <Button
                size="sm"
                className="mt-2"
                onClick={() => {
                  set("amount", String(suggestion));
                  setSmallStartApplied(true);
                }}
              >
                そうする
              </Button>
            </div>
          )}
        </div>
      )}

      {step === 3 && (
        <div className="space-y-4">
          <div>
            <p className="mb-2 text-label">曜日</p>
            <div className="flex gap-1">
              {DAY_LABELS.map((label, i) => (
                <button
                  key={i}
                  type="button"
                  onClick={() => toggleDay(i)}
                  className={`min-h-12 flex-1 rounded-2xl border-2 border-b-4 text-label ${
                    form.days.includes(i)
                      ? "border-primary-edge bg-primary text-white"
                      : "border-border bg-surface"
                  }`}
                  aria-pressed={form.days.includes(i)}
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
            value={form.time}
            onChange={(e) => set("time", e.target.value)}
          />
          <TextField
            label="きっかけ行動"
            value={form.cue}
            onChange={(e) => set("cue", e.target.value)}
            placeholder="例: 夕食の後"
            hint="時刻ときっかけ行動の少なくとも一方を入力してください"
          />
          <TextField
            label="場所"
            value={form.place}
            onChange={(e) => set("place", e.target.value)}
            placeholder="例: ジム"
            maxLength={40}
          />
          <TextField
            label="やり方（任意）"
            value={form.how}
            onChange={(e) => set("how", e.target.value)}
            placeholder="例: ゆっくり"
            maxLength={80}
          />
          <TextField
            label={`環境設計メモ${persona === "regret" ? "" : "（任意）"}`}
            value={form.commitmentNote}
            onChange={(e) => set("commitmentNote", e.target.value)}
            placeholder="例: スマホを別室に置く"
          />
          {persona === "notfun" && (
            <TextField
              label="楽しくする工夫"
              value={form.funNote}
              onChange={(e) => set("funNote", e.target.value)}
              placeholder="例: 好きな音楽を聴きながらやる"
            />
          )}
        </div>
      )}

      {step === 4 && (
        <div className="space-y-6">
          <p className="card p-4 text-h2" data-testid="intention">
            {formatIntention(buildHabit())}
          </p>
          <JudgeSettings value={judge} onChange={setJudge} />
        </div>
      )}
    </LessonShell>
  );
}
