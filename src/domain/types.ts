export type LocalDate = string; // 'YYYY-MM-DD'

export type HabitKind = "build" | "replace";
export type HabitStatus = "active" | "graduated" | "ended";

export interface Habit {
  id: string;
  kind: HabitKind;
  name: string;
  replacesText?: string;
  purpose: string;
  unit: string;
  amount: number;
  minAmount: number;
  amountChangedOn: LocalDate;
  schedule: {
    days: number[];
    time?: string;
    cue?: string;
  };
  place: string;
  how: string;
  commitmentNote?: string;
  funNote?: string;
  status: HabitStatus;
  startedOn: LocalDate;
  endedOn?: LocalDate;
  endNote?: string;
  createdAt: string;
  /** AI審判の設定(JUDGE_SPEC 3.1)。ない習慣は AI審判を使わない */
  judge?: JudgeConfig;
}

export interface Log {
  id: string;
  habitId: string;
  date: LocalDate;
  done: boolean;
  amount: number;
  reasonTagIds: string[];
  memo?: string;
  recordedAt: string;
  /** AI審判が付けた記録だけに入る。人が手を加えたら消す(JUDGE_SPEC 3.2, 8.4) */
  judgementId?: string;
}

export interface ReasonTag {
  id: string;
  label: string;
  builtIn: boolean;
  archived: boolean;
}

export interface WeeklyCheck {
  id: string;
  habitId: string;
  weekStart: LocalDate;
  automaticity: [number, number, number, number];
  review?: {
    stillUseful: number;
    wouldChooseAgain: boolean;
    decision: "continue" | "reduce" | "end";
  };
  answeredAt: string;
}

export interface Countermeasure {
  id: string;
  habitId: string;
  conditionKey: string;
  conditionLabel: string;
  action: string;
  createdOn: LocalDate;
}

export type Persona =
  | "regret"
  | "optimist"
  | "meaning"
  | "selfblame"
  | "notfun";

export interface Settings {
  id: "singleton";
  persona?: Persona;
  showStreak: boolean;
  lastExportAt?: string;
  onboarded: boolean;
  /** 記録した時の音。未設定はオン */
  sound?: boolean;
  /** 記録した時の振動。未設定はオン */
  haptics?: boolean;
}

// ---- AI審判(JUDGE_SPEC 3.1, 3.2) ----

export type EvidenceKind = "photo" | "text";

export interface JudgeConfig {
  enabled: boolean;
  evidence: EvidenceKind;
  /** クリア条件。1〜200文字 */
  criterion: string;
  /** なりたい自分。1〜100文字 */
  selfImage: string;
  /** 0〜1.5、初期値0.7 */
  temperature: number;
  /** 初期値3。温度0の時は1に固定する */
  votes: 1 | 3 | 5;
}

export type FinalVerdict = "clear" | "not_clear" | "undecided";
export type JudgementStatus = "sending" | "queued" | "running" | "done" | "error";

export interface VoteCounts {
  clear: number;
  notClear: number;
  unsure: number;
  invalid: number;
}

export interface Judgement {
  /** crypto.randomUUID()。二重送信の防止にも使う */
  id: string;
  habitId: string;
  /** 提出した日のローカル日付 */
  date: LocalDate;
  submittedAt: string;
  status: JudgementStatus;
  configSnapshot: JudgeConfig;
  amountSnapshot: number;
  aiVerdict?: FinalVerdict;
  /** 利用者が直した場合だけ入る */
  userVerdict?: "clear" | "not_clear";
  reason?: string;
  reflection?: string;
  votes?: VoteCounts;
  errorCode?: string;
  /** 記録に反映済みの結果 */
  appliedVerdict?: FinalVerdict;
  /** 「記録なし」の理由を上書きした場合の、元の記録 */
  previousLog?: Log;
}
