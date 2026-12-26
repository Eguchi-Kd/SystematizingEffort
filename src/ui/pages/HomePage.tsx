import { useCallback, useRef, useState } from "react";
import { Link } from "react-router";
import { useLiveQuery } from "dexie-react-hooks";
import { db } from "../../db/db";
import {
  pendingJudgementKeys,
  recordDone,
  recordMissed,
  undoLog,
} from "../../db/repo";
import {
  toLocalDate,
  addDays,
  diffDays,
  weekdayOf,
  weekStartOf,
} from "../../domain/dates";
import { formatDateShort } from "../../domain/display";
import { formatIntention } from "../../domain/formatIntention";
import { pendingReasonPrompts } from "../../domain/reasons";
import { isScheduled, scheduledDates, sortByTime } from "../../domain/schedule";
import type { Habit, Judgement, Log, ReasonTag } from "../../domain/types";
import Art from "../art/Art";
import Mascot from "../art/Mascot";
import Button from "../components/Button";
import BottomSheet from "../components/BottomSheet";
import JudgePanel from "../components/JudgePanel";
import { JUDGE_ONLY_PAST_NOTE } from "../../judge/messages";
import FieldLabel from "../components/FieldLabel";
import PathNode from "../components/PathNode";
import { useRecorded } from "../feedback/useRecorded";

function ReasonNode({
  habitName,
  date,
  tags,
  isNext,
  isLast,
  onSelect,
  onSkip,
  onDefer,
}: {
  habitName: string;
  date: string;
  tags: ReasonTag[];
  isNext: boolean;
  isLast: boolean;
  onSelect: (tagId: string) => void;
  onSkip: () => void;
  onDefer: () => void;
}) {
  // 理由はタグ1つの1タップで残せるように、次の1つでなくてもタグを出す
  return (
    <PathNode state={isNext ? "next" : "todo"} icon="icon-reason" isLast={isLast} testId="path-reason">
      <div className="w-full">
        <p className="mb-3 text-label">
          {formatDateShort(date)} {habitName} は記録なし。何があった?
        </p>
        <div className="mb-1 flex flex-wrap gap-2">
          {tags.map((tag) => (
            <button
              key={tag.id}
              onClick={() => onSelect(tag.id)}
              className="min-h-11 rounded-full border-2 border-b-4 border-border bg-surface px-4 text-label"
              aria-label={tag.label}
            >
              {tag.label}
            </button>
          ))}
        </div>
        <div className="flex gap-2">
          <Button variant="ghost" size="sm" onClick={onSkip}>
            理由なし
          </Button>
          <Button variant="ghost" size="sm" onClick={onDefer}>
            あとで
          </Button>
        </div>
      </div>
    </PathNode>
  );
}

/**
 * 「記録済み」の札。押せないことが分かるように、立体の枠を付けず、チェックの絵と塗りの丸い札にする。
 * 押せる操作(取り消す・追加で記録)は枠のある立体ボタンにして、見分けられるようにする
 */
function RecordedBadge({ children }: { children: React.ReactNode }) {
  return (
    <span
      className="inline-flex items-center gap-1 rounded-full bg-primary-tint py-1 pl-1 pr-3 text-label text-primary"
      data-testid="recorded-badge"
    >
      <Art id="icon-check" size={20} />
      {children}
    </span>
  );
}

function HabitNode({
  habit,
  log,
  today,
  weeklyDone,
  weeklyScheduled,
  latestJudgement,
  isNext,
  isLast,
}: {
  habit: Habit;
  log?: Log;
  today: string;
  weeklyDone?: number;
  weeklyScheduled?: number;
  latestJudgement?: Judgement;
  isNext: boolean;
  isLast: boolean;
}) {
  const recorded = useRecorded();
  const [amountSheetOpen, setAmountSheetOpen] = useState(false);
  const [customAmount, setCustomAmount] = useState("");
  // 量が1未満のまま「記録する」を押した後だけ、見出しの隣に理由を出す
  const [amountError, setAmountError] = useState<string | undefined>(undefined);
  const longPressTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const longPressed = useRef(false);

  const handleDone = useCallback(async () => {
    // 長押しで量のシートを開いた時は、指を離した時のクリックで記録しない
    if (longPressed.current) {
      longPressed.current = false;
      return;
    }
    await recordDone(habit.id, today, undefined, db);
    recorded();
  }, [habit.id, today, recorded]);

  const handleUndo = useCallback(async () => {
    await undoLog(habit.id, today, db);
  }, [habit.id, today]);

  const handleLongPressStart = useCallback(() => {
    longPressed.current = false;
    longPressTimer.current = setTimeout(() => {
      longPressed.current = true;
      setCustomAmount(String(habit.amount));
      setAmountSheetOpen(true);
    }, 500);
  }, [habit.amount]);

  const handleLongPressEnd = useCallback(() => {
    if (longPressTimer.current) {
      clearTimeout(longPressTimer.current);
      longPressTimer.current = null;
    }
  }, []);

  const handleCustomRecord = useCallback(async () => {
    const amt = Number(customAmount);
    if (!(amt > 0)) {
      setAmountError("1以上にしてください");
      return;
    }
    setAmountError(undefined);
    await recordDone(habit.id, today, amt, db);
    setAmountSheetOpen(false);
    recorded();
  }, [habit.id, today, customAmount, recorded]);

  const handleAddMore = useCallback(() => {
    setCustomAmount(String(habit.amount));
    setAmountSheetOpen(true);
  }, [habit.amount]);

  const isDone = log?.done === true;
  const state = isDone ? "done" : isNext ? "next" : "todo";
  // AI審判を使う習慣は、AI の判定だけで記録する(利用者の依頼)。
  // 「やった」「取り消す」「追加で記録」は出さず、JudgePanel の提出を主な操作にする
  const judged = habit.judge?.enabled === true;

  return (
    <PathNode state={state} icon="icon-habit" isLast={isLast} testId="path-habit">
      <div className="w-full min-w-0">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <p className={state === "next" ? "text-h2" : "text-label"}>{habit.name}</p>
            {state !== "done" && (
              <p className="mt-0.5 text-caption text-text-2">{formatIntention(habit)}</p>
            )}
          </div>
          {state === "todo" && !judged && (
            <Button
              size="sm"
              onClick={handleDone}
              onPointerDown={handleLongPressStart}
              onPointerUp={handleLongPressEnd}
              onPointerLeave={handleLongPressEnd}
              aria-label={`${habit.name} やった`}
              className="shrink-0"
            >
              やった
            </Button>
          )}
        </div>

        {weeklyDone !== undefined && weeklyScheduled !== undefined && (
          <p className="mt-1 text-caption text-text-2">
            今週 {weeklyDone}/{weeklyScheduled} 回
          </p>
        )}

        {isDone && (
          <div className="mt-2 space-y-1">
            <RecordedBadge>
              記録済み {log.amount}
              {habit.unit}
            </RecordedBadge>
            {!judged && (
              <div className="flex flex-wrap gap-2">
                <Button variant="secondary" size="sm" onClick={handleUndo} aria-label="取り消す">
                  取り消す
                </Button>
                <Button variant="secondary" size="sm" onClick={handleAddMore} aria-label="追加で記録">
                  追加で記録
                </Button>
              </div>
            )}
          </div>
        )}

        {state === "next" && !judged && (
          <Button
            size="lg"
            block
            className="mt-4"
            onClick={handleDone}
            onPointerDown={handleLongPressStart}
            onPointerUp={handleLongPressEnd}
            onPointerLeave={handleLongPressEnd}
            aria-label={`${habit.name} やった`}
          >
            やった
          </Button>
        )}

        <JudgePanel habit={habit} latest={latestJudgement} done={isDone} prominent={state === "next"} />
      </div>

      <BottomSheet
        open={amountSheetOpen}
        onClose={() => setAmountSheetOpen(false)}
        title="量を入力"
      >
        <FieldLabel htmlFor={`amount-${habit.id}`} error={amountError}>
          量
        </FieldLabel>
        <div className="flex items-center gap-3">
          <input
            id={`amount-${habit.id}`}
            type="number"
            value={customAmount}
            onChange={(e) => {
              setCustomAmount(e.target.value);
              if (Number(e.target.value) > 0) setAmountError(undefined);
            }}
            min="1"
            className="field flex-1"
            autoFocus
          />
          <span className="text-label">{habit.unit}</span>
        </div>
        <Button
          size="lg"
          block
          className="mt-3"
          onClick={handleCustomRecord}
        >
          記録する
        </Button>
      </BottomSheet>
    </PathNode>
  );
}

function PastRecordsSheet({
  habits,
  logs,
  today,
  open,
  onClose,
}: {
  habits: Habit[];
  logs: Log[];
  today: string;
  open: boolean;
  onClose: () => void;
}) {
  const recorded = useRecorded();
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const past3 = [addDays(today, -1), addDays(today, -2), addDays(today, -3)];

  const logMap = new Map(logs.map((l) => [`${l.habitId}:${l.date}`, l]));

  return (
    <BottomSheet open={open} onClose={onClose} title="過去の記録を直す">
      <div className="mb-4 flex gap-2">
        {past3.map((d) => (
          <button
            key={d}
            onClick={() => setSelectedDate(d)}
            aria-pressed={selectedDate === d}
            className={`min-h-12 flex-1 rounded-2xl border-2 border-b-4 text-label ${
              selectedDate === d
                ? "border-primary bg-primary-tint"
                : "border-border bg-surface"
            }`}
          >
            {formatDateShort(d)}
          </button>
        ))}
      </div>

      {selectedDate && (
        <div className="space-y-2">
          {habits
            .filter((h) => h.status === "active")
            .map((h) => {
              const log = logMap.get(`${h.id}:${selectedDate}`);
              const isDone = log?.done === true;
              return (
                <div
                  key={h.id}
                  className="flex min-h-14 items-center justify-between rounded-2xl bg-surface-2 px-3 py-1"
                >
                  <span className="text-label">
                    {h.name}
                  </span>
                  {h.judge?.enabled ? (
                    // AI審判を使う習慣は、過去の日付も自分では記録・取り消しできない
                    <span className="text-caption text-text-2">
                      {isDone ? "記録済み・" : ""}
                      {JUDGE_ONLY_PAST_NOTE}
                    </span>
                  ) : isDone ? (
                    <span className="flex items-center gap-2">
                      <RecordedBadge>記録済み</RecordedBadge>
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={async () => {
                          await undoLog(h.id, selectedDate, db);
                        }}
                      >
                        取り消す
                      </Button>
                    </span>
                  ) : (
                    <Button
                      size="sm"
                      onClick={async () => {
                        await recordDone(h.id, selectedDate, undefined, db);
                        recorded();
                      }}
                    >
                      やった
                    </Button>
                  )}
                </div>
              );
            })}
        </div>
      )}
    </BottomSheet>
  );
}

export default function HomePage() {
  const recorded = useRecorded();
  const today = toLocalDate(new Date());
  const habits = useLiveQuery(() => db.habits.toArray()) ?? [];
  const logs = useLiveQuery(() => db.logs.toArray()) ?? [];
  const allTags = useLiveQuery(() => db.reasonTags.toArray()) ?? [];
  const tags = allTags.filter((t) => !t.archived);
  const settings = useLiveQuery(() => db.settings.get("singleton"));
  const weeklyChecks = useLiveQuery(() => db.weeklyChecks.toArray()) ?? [];
  const judgements = useLiveQuery(() => db.judgements.toArray()) ?? [];

  const [deferredReasons, setDeferredReasons] = useState<Set<string>>(
    new Set(),
  );
  const [pastSheetOpen, setPastSheetOpen] = useState(false);
  const [offExpanded, setOffExpanded] = useState(false);

  const activeHabits = habits.filter((h) => h.status === "active");

  if (activeHabits.length === 0 && habits.length === 0) {
    return (
      <div className="flex min-h-[80dvh] flex-col items-center justify-center gap-6 p-4 pb-24">
        <Mascot pose="point" says="まず習慣を1つつくります" size={120} />
        <Link to="/habits/new" className="w-full">
          <Button size="lg" block>
            最初の習慣をつくる
          </Button>
        </Link>
      </div>
    );
  }

  // 確認中の AI審判がある日は「記録なし。何があった?」と聞かない(JUDGE_SPEC 8.4)
  const prompts = pendingReasonPrompts(
    activeHabits,
    logs,
    today,
    pendingJudgementKeys(judgements),
  ).filter((p) => !deferredReasons.has(`${p.habitId}:${p.date}`));

  const logMap = new Map(logs.map((l) => [`${l.habitId}:${l.date}`, l]));
  // 今日提出した判定のうち、最新のもの
  const latestToday = new Map<string, Judgement>();
  for (const j of judgements) {
    if (j.date !== today) continue;
    const cur = latestToday.get(j.habitId);
    if (!cur || cur.submittedAt < j.submittedAt) latestToday.set(j.habitId, j);
  }
  // 習慣は時刻の早い順に並べる(時刻のない習慣は後ろ)
  const sortedHabits = sortByTime(activeHabits);
  const scheduledToday = sortedHabits.filter((h) => isScheduled(h, today));
  const offSchedule = sortedHabits.filter((h) => !isScheduled(h, today));

  const isOptimist = settings?.persona === "optimist";
  const thisWeekStartHome = weekStartOf(today);
  const thisWeekEndHome = addDays(thisWeekStartHome, 6);
  const weeklyStats = isOptimist
    ? new Map(
        activeHabits.map((h) => {
          const sched = scheduledDates(h, thisWeekStartHome, thisWeekEndHome);
          const done = sched.filter(
            (d) => logMap.get(`${h.id}:${d}`)?.done === true,
          ).length;
          return [h.id, { done, scheduled: sched.length }];
        }),
      )
    : null;

  const wd = weekdayOf(today);
  const showWeekly =
    (wd === 5 || wd === 6 || wd === 0) &&
    activeHabits.some(
      (h) =>
        !weeklyChecks.some(
          (c) => c.habitId === h.id && c.weekStart === thisWeekStartHome,
        ),
    );

  const showBackup =
    activeHabits.length > 0 &&
    (!settings?.lastExportAt ||
      diffDays(today, settings.lastExportAt.slice(0, 10)) >= 7);

  // 道に並べる順: 理由の入力 → 週次チェック → 今日の習慣 → バックアップ。
  // まだ済んでいない最初の1つだけを大きく広げる(次にやることを常に1つにする)
  type Step =
    | { kind: "reason"; key: string; habitId: string; date: string }
    | { kind: "weekly"; key: string }
    | { kind: "habit"; key: string; habit: Habit; done: boolean }
    | { kind: "backup"; key: string };
  const steps: Step[] = [
    ...prompts.map((p) => ({
      kind: "reason" as const,
      key: `reason:${p.habitId}:${p.date}`,
      habitId: p.habitId,
      date: p.date,
    })),
    ...(showWeekly ? [{ kind: "weekly" as const, key: "weekly" }] : []),
    ...scheduledToday.map((h) => ({
      kind: "habit" as const,
      key: `habit:${h.id}`,
      habit: h,
      done: logMap.get(`${h.id}:${today}`)?.done === true,
    })),
    ...(showBackup ? [{ kind: "backup" as const, key: "backup" }] : []),
  ];
  const nextKey = steps.find((st) => !(st.kind === "habit" && st.done))?.key;
  const allDone = scheduledToday.length > 0 && nextKey === undefined;

  return (
    <div className="flex-1 p-4 pb-24">
      <header className="mb-5 flex items-end justify-between">
        <div>
          <p className="text-caption text-text-2">{formatDateShort(today)}</p>
          <h1 className="text-h1">きょうの道</h1>
        </div>
      </header>

      {steps.length === 0 && (
        <div className="mb-6 flex flex-col items-center gap-3 py-6">
          <Mascot pose="sit" says="今日は予定の習慣がありません" />
        </div>
      )}

      {steps.length > 0 && (
        <ol className="mb-6 list-none p-0" aria-label="きょうの道">
          {steps.map((st, i) => {
            const isNext = st.key === nextKey;
            const isLast = i === steps.length - 1;
            if (st.kind === "reason") {
              const habit = habits.find((h) => h.id === st.habitId);
              if (!habit) return null;
              return (
                <ReasonNode
                  key={st.key}
                  habitName={habit.name}
                  date={st.date}
                  tags={tags}
                  isNext={isNext}
                  isLast={isLast}
                  onSelect={async (tagId) => {
                    await recordMissed(st.habitId, st.date, [tagId], undefined, db);
                    recorded();
                  }}
                  onSkip={async () => {
                    await recordMissed(st.habitId, st.date, [], undefined, db);
                    recorded();
                  }}
                  onDefer={() => {
                    setDeferredReasons((prev) => {
                      const next = new Set(prev);
                      next.add(`${st.habitId}:${st.date}`);
                      return next;
                    });
                  }}
                />
              );
            }
            if (st.kind === "weekly") {
              return (
                <PathNode key={st.key} state={isNext ? "next" : "todo"} icon="icon-weekly" isLast={isLast} testId="path-weekly">
                  <div className="flex w-full items-center justify-between gap-2">
                    <span className={isNext ? "text-h2" : "text-label"}>今週のチェック（1分）</span>
                    <Link to="/weekly">
                      <Button size={isNext ? "md" : "sm"}>始める</Button>
                    </Link>
                  </div>
                </PathNode>
              );
            }
            if (st.kind === "habit") {
              const ws = weeklyStats?.get(st.habit.id);
              return (
                <HabitNode
                  key={st.key}
                  habit={st.habit}
                  log={logMap.get(`${st.habit.id}:${today}`)}
                  today={today}
                  weeklyDone={ws?.done}
                  weeklyScheduled={ws?.scheduled}
                  latestJudgement={latestToday.get(st.habit.id)}
                  isNext={isNext}
                  isLast={isLast}
                />
              );
            }
            return (
              <PathNode key={st.key} state={isNext ? "next" : "todo"} icon="icon-backup" isLast={isLast} testId="path-backup">
                <div className="flex w-full flex-wrap items-center justify-between gap-2">
                  <span className="text-label">バックアップを取りましょう</span>
                  <Link to="/settings">
                    <Button variant="secondary" size="sm">
                      設定画面でエクスポート
                    </Button>
                  </Link>
                </div>
              </PathNode>
            );
          })}
        </ol>
      )}

      {allDone && (
        <div className="mb-6 flex justify-center">
          <Mascot pose="sit" says="今日の予定はすべて記録済みです" size={72} />
        </div>
      )}

      {offSchedule.length > 0 && (
        <section className="mb-4">
          <button
            onClick={() => setOffExpanded(!offExpanded)}
            aria-expanded={offExpanded}
            className="mb-3 flex min-h-12 w-full items-center justify-between rounded-2xl border-2 border-border bg-surface px-4 text-label text-text-2"
          >
            今日は予定のない習慣
            <span aria-hidden="true">{offExpanded ? "▲" : "▼"}</span>
          </button>
          {offExpanded && (
            <ol className="list-none p-0">
              {offSchedule.map((h, i) => {
                const ws = weeklyStats?.get(h.id);
                return (
                  <HabitNode
                    key={h.id}
                    habit={h}
                    log={logMap.get(`${h.id}:${today}`)}
                    today={today}
                    weeklyDone={ws?.done}
                    weeklyScheduled={ws?.scheduled}
                    latestJudgement={latestToday.get(h.id)}
                    isNext={false}
                    isLast={i === offSchedule.length - 1}
                  />
                );
              })}
            </ol>
          )}
        </section>
      )}

      <Button variant="secondary" block onClick={() => setPastSheetOpen(true)} className="gap-2">
        <Art id="icon-calendar" size={24} />
        過去の記録を直す
      </Button>

      <PastRecordsSheet
        habits={habits}
        logs={logs}
        today={today}
        open={pastSheetOpen}
        onClose={() => setPastSheetOpen(false)}
      />
    </div>
  );
}
