import { useState } from "react";
import { useNavigate } from "react-router";
import { db } from "../../db/db";
import type { Persona } from "../../domain/types";
import Mascot from "../art/Mascot";
import Button from "../components/Button";
import LessonShell from "../components/LessonShell";
import ScaleInput from "../components/ScaleInput";

const QUESTIONS: { text: string; persona: Persona }[] = [
  {
    text: "やるべきことはわかっているのに、できずに後悔することが多い",
    persona: "regret",
  },
  {
    text: "努力しなくても、たいていは何とかなると思う",
    persona: "optimist",
  },
  {
    text: "続けている途中で「これに意味があるのか」と止まってしまう",
    persona: "meaning",
  },
  {
    text: "続かないのは自分の意志が弱いからだと思う",
    persona: "selfblame",
  },
  {
    text: "努力はそもそも楽しくない",
    persona: "notfun",
  },
];

export default function OnboardingPage() {
  const navigate = useNavigate();
  const [scores, setScores] = useState<(number | null)[]>(
    Array(5).fill(null) as (number | null)[],
  );

  const handleScore = (qi: number, score: number) => {
    setScores((prev) => {
      const next = [...prev];
      next[qi] = score;
      return next;
    });
  };

  const handleSubmit = async () => {
    const personaScores = QUESTIONS.map((q, i) => ({
      persona: q.persona,
      score: scores[i] ?? 0,
    }));

    personaScores.sort((a, b) => b.score - a.score);
    const topPersona = personaScores[0].persona;

    const settings = await db.settings.get("singleton");
    await db.settings.put({
      ...(settings ?? {
        id: "singleton" as const,
        showStreak: true,
        onboarded: false,
      }),
      persona: topPersona,
      onboarded: true,
    });

    navigate("/");
  };

  const handleSkip = async () => {
    const settings = await db.settings.get("singleton");
    await db.settings.put({
      ...(settings ?? {
        id: "singleton" as const,
        showStreak: true,
        onboarded: false,
      }),
      onboarded: true,
    });

    navigate("/");
  };

  const allAnswered = scores.every((s) => s !== null);
  // 0 は案内の画面。1〜5 が問い。答えると少し後に次の問いへ進む
  const [step, setStep] = useState(0);
  const total = QUESTIONS.length;

  if (step === 0) {
    return (
      <main className="flex min-h-dvh flex-col justify-between bg-bg p-4">
        <div className="flex flex-1 flex-col items-center justify-center gap-6 text-center">
          <Mascot pose="wave" size={128} />
          <h1 className="text-h1">はじめに5問だけ答えてください</h1>
          <p className="text-text-2">答えに合わせて、習慣のつくり方の案内が少し変わります。あとから設定でやり直せます</p>
        </div>
        <div className="bottom-actions flex flex-col gap-2">
          <Button size="lg" block onClick={() => setStep(1)}>
            始める
          </Button>
          <Button size="lg" block variant="ghost" onClick={handleSkip}>
            スキップ
          </Button>
        </div>
      </main>
    );
  }

  const qi = step - 1;
  const isLast = step === total;
  return (
    <LessonShell
      step={step}
      total={total}
      title={QUESTIONS[qi].text}
      onClose={handleSkip}
      onBack={() => setStep(step - 1)}
      primaryLabel={isLast ? "診断する" : "次へ"}
      primaryDisabled={isLast ? !allAnswered : scores[qi] === null}
      onPrimary={isLast ? handleSubmit : () => setStep(step + 1)}
      footer={
        <Button variant="ghost" onClick={handleSkip}>
          スキップ
        </Button>
      }
    >
      <p className="text-text-2">どのくらい当てはまりますか?</p>
      <ScaleInput
        key={qi}
        label={QUESTIONS[qi].text}
        value={scores[qi]}
        onChange={(score) => handleScore(qi, score)}
        onAutoAdvance={isLast ? undefined : () => setStep((s) => Math.min(s + 1, total))}
      />
    </LessonShell>
  );
}
