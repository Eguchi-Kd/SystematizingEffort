import { useState } from "react";
import { useNavigate } from "react-router";
import { useLiveQuery } from "dexie-react-hooks";
import { db } from "../../db/db";
import { saveWeeklyCheck, setHabitStatus } from "../../db/repo";
import { toLocalDate, weekStartOf } from "../../domain/dates";
import { graduationEligible } from "../../domain/automaticity";
import { reviewDue } from "../../domain/review";
import type { WeeklyCheck } from "../../domain/types";
import Mascot from "../art/Mascot";
import Button from "../components/Button";
import LessonShell from "../components/LessonShell";
import ScaleInput from "../components/ScaleInput";
import { useRecorded } from "../feedback/useRecorded";

const AUTO_QUESTIONS = [
  "考えなくても始めている",
  "やらないと落ち着かない",
  "始めるのに意志の力がいらない",
  "気づいたらやっている",
];

export default function WeeklyCheckPage() {
  const navigate = useNavigate();
  const recorded = useRecorded();
  const habits = useLiveQuery(() => db.habits.toArray()) ?? [];
  const logs = useLiveQuery(() => db.logs.toArray()) ?? [];
  const allChecks = useLiveQuery(() => db.weeklyChecks.toArray()) ?? [];
  const settings = useLiveQuery(() => db.settings.get("singleton"));

  const today = toLocalDate(new Date());
  const thisWeekStart = weekStartOf(today);

  const activeHabits = habits.filter((h) => h.status === "active");
  const unchecked = activeHabits.filter(
    (h) =>
      !allChecks.some(
        (c) => c.habitId === h.id && c.weekStart === thisWeekStart,
      ),
  );

  // この画面で答え終えた習慣。保存すると unchecked から外れるので、位置(添字)では数えない
  const [answered, setAnswered] = useState<string[]>([]);
  // 保存した後も「定着済みに移しますか?」が終わるまでは、同じ習慣を指し続ける
  const [pinnedId, setPinnedId] = useState<string | null>(null);
  const [autoScores, setAutoScores] = useState<(number | null)[]>([
    null,
    null,
    null,
    null,
  ]);
  const [phase, setPhase] = useState<"auto" | "review" | "graduation">("auto");
  // 1画面1問。auto は 0〜3 問目、review は 0=役立っているか 1=また選ぶか 2=どうするか
  const [question, setQuestion] = useState(0);
  const [stillUseful, setStillUseful] = useState<number | null>(null);
  const [wouldChoose, setWouldChoose] = useState<boolean | null>(null);
  const [decision, setDecision] = useState<"continue" | "reduce" | "end" | null>(
    null,
  );

  const remaining = unchecked.filter((h) => !answered.includes(h.id) && h.id !== pinnedId);
  const pinned = pinnedId ? activeHabits.find((h) => h.id === pinnedId) : undefined;
  const current = pinned ?? remaining[0];

  if (!current) {
    return (
      <div className="flex min-h-[80dvh] flex-1 flex-col items-center justify-center gap-6 p-4 pb-24">
        <h1 className="text-h1">週次チェック</h1>
        <Mascot pose="sit" size={96} />
        <p className="text-center text-label text-text-2">今週のチェックは完了しています</p>
        <Button size="lg" block onClick={() => navigate("/")}>
          ホームに戻る
        </Button>
      </div>
    );
  }

  const habit = current;
  const position = answered.length + 1;
  const count = answered.length + 1 + remaining.length - (pinned ? 0 : 1);
  const habitLogs = logs.filter((l) => l.habitId === habit.id);
  const habitChecks = allChecks.filter((c) => c.habitId === habit.id);
  const needsReview = reviewDue(habit, habitChecks, today, settings?.persona);
  const canGraduate = graduationEligible(habit, habitLogs, habitChecks, today);

  const allAutoAnswered = autoScores.every((s) => s !== null);

  const handleAutoScore = (qi: number, score: number) => {
    setAutoScores((prev) => {
      const next = [...prev];
      next[qi] = score;
      return next;
    });
  };

  const handleAutoNext = () => {
    if (needsReview) {
      setPhase("review");
      setQuestion(0);
    } else {
      submitCheck();
    }
  };


  const submitCheck = async (
    reviewData?: WeeklyCheck["review"],
    skipGraduation = false,
  ) => {
    const check: WeeklyCheck = {
      id: crypto.randomUUID(),
      habitId: habit.id,
      weekStart: thisWeekStart,
      automaticity: autoScores as [number, number, number, number],
      review: reviewData,
      answeredAt: new Date().toISOString(),
    };

    setPinnedId(habit.id);
    await saveWeeklyCheck(check, db);
    recorded();

    if (reviewData?.decision === "end") {
      moveToNext();
      return;
    }

    if (reviewData?.decision === "reduce") {
      navigate(`/habits/${habit.id}/edit`);
      return;
    }

    if (!skipGraduation && canGraduate) {
      setPhase("graduation");
      return;
    }

    moveToNext();
  };

  const handleDecision = async () => {
    if (decision === null || stillUseful === null || wouldChoose === null) return;
    await submitCheck({
      stillUseful,
      wouldChooseAgain: wouldChoose,
      decision,
    });
  };

  const handleGraduate = async (yes: boolean) => {
    if (yes) {
      await setHabitStatus(habit.id, "graduated", undefined, db);
    }
    moveToNext();
  };

  const moveToNext = () => {
    setAutoScores([null, null, null, null]);
    setStillUseful(null);
    setWouldChoose(null);
    setDecision(null);
    setPhase("auto");
    setQuestion(0);
    setAnswered((prev) => [...prev, habit.id]);
    setPinnedId(null);
  };

  const lead = (
    <p className="text-caption text-text-2">
      週次チェック {position}/{count} 件目 ・ <span className="text-label text-text">{habit.name}</span>
    </p>
  );
  const autoTotal = AUTO_QUESTIONS.length;
  const total = autoTotal + (needsReview ? 3 : 0);

  if (phase === "graduation") {
    return (
      <LessonShell step={total} total={total} title="定着したようです。「定着済み」に移しますか?" onClose={() => navigate("/")} lead={lead}>
        <Mascot pose="read" size={96} />
        <div className="mt-auto flex flex-col gap-2">
          <Button size="lg" block onClick={() => handleGraduate(true)}>
            定着済みにする
          </Button>
          <Button size="lg" block variant="secondary" onClick={() => handleGraduate(false)}>
            まだ続ける
          </Button>
        </div>
      </LessonShell>
    );
  }

  if (phase === "auto") {
    const lastAuto = question === autoTotal - 1;
    return (
      <LessonShell
        step={question + 1}
        total={total}
        title={AUTO_QUESTIONS[question]}
        onClose={() => navigate("/")}
        onBack={question > 0 ? () => setQuestion(question - 1) : undefined}
        lead={lead}
        primaryLabel={lastAuto ? (needsReview ? "次へ" : "記録する") : "次へ"}
        primaryDisabled={lastAuto ? !allAutoAnswered : autoScores[question] === null}
        onPrimary={lastAuto ? handleAutoNext : () => setQuestion(question + 1)}
      >
        <p className="text-text-2">この1週間について答えてください</p>
        <ScaleInput
          key={`${habit.id}-${question}`}
          label={AUTO_QUESTIONS[question]}
          value={autoScores[question]}
          onChange={(score) => handleAutoScore(question, score)}
          onAutoAdvance={lastAuto ? undefined : () => setQuestion((q) => Math.min(q + 1, autoTotal - 1))}
        />
      </LessonShell>
    );
  }

  // review
  const reviewTitles = [
    "この習慣は、始めた目的にまだ役立っていますか?",
    "今ゼロから始めるとしても、この習慣を選びますか?",
    "これからどうしますか?",
  ];
  const lastReview = question === 2;
  return (
    <LessonShell
      step={autoTotal + question + 1}
      total={total}
      title={reviewTitles[question]}
      onClose={() => navigate("/")}
      onBack={question > 0 ? () => setQuestion(question - 1) : () => setPhase("auto")}
      lead={lead}
      primaryLabel={lastReview ? "記録する" : "次へ"}
      primaryDisabled={
        lastReview
          ? stillUseful === null || wouldChoose === null || decision === null
          : question === 0
            ? stillUseful === null
            : wouldChoose === null
      }
      onPrimary={lastReview ? handleDecision : () => setQuestion(question + 1)}
    >
      {question === 0 && (
        <>
          <p className="card p-3 text-label">目的: {habit.purpose || "(未入力)"}</p>
          <ScaleInput
            label={reviewTitles[0]}
            value={stillUseful}
            onChange={setStillUseful}
            low="役立っていない"
            high="役立っている"
            onAutoAdvance={() => setQuestion(1)}
          />
        </>
      )}
      {question === 1 && (
        <div role="radiogroup" aria-label={reviewTitles[1]} className="grid grid-cols-2 gap-3">
          {([
            [true, "はい"],
            [false, "いいえ"],
          ] as const).map(([v, label]) => (
            <button
              key={label}
              type="button"
              role="radio"
              aria-checked={wouldChoose === v}
              onClick={() => setWouldChoose(v)}
              className={`min-h-20 rounded-2xl border-2 border-b-4 text-h2 ${
                wouldChoose === v ? "border-primary bg-primary-tint" : "border-border bg-surface"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      )}
      {question === 2 && (
        // 続ける・減らす・やめるは同じ見た目で並べる(やめるのも正当な選択肢)
        <div role="radiogroup" aria-label={reviewTitles[2]} className="flex flex-col gap-2">
          {([
            ["continue", "続ける"],
            ["reduce", "量を減らす"],
            ["end", "やめる"],
          ] as const).map(([v, label]) => (
            <button
              key={v}
              type="button"
              role="radio"
              aria-checked={decision === v}
              onClick={() => setDecision(v)}
              className={`min-h-14 rounded-2xl border-2 border-b-4 text-label ${
                decision === v ? "border-primary bg-primary-tint" : "border-border bg-surface"
              }`}
            >
              {decision === v && <span aria-hidden="true">✓ </span>}
              {label}
            </button>
          ))}
          <p className="text-center text-caption text-text-2">やめるのも判断です</p>
        </div>
      )}
    </LessonShell>
  );
}
