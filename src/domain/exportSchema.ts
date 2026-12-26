import { z } from "zod";

const localDateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

/** 前後の空白を除いて、コードポイント単位で数える(JUDGE_SPEC 3.3) */
export function countChars(text: string): number {
  return [...text.trim()].length;
}

const boundedText = (min: number, max: number) =>
  z.string().refine((s) => countChars(s) >= min && countChars(s) <= max, {
    message: `${min}〜${max}文字で入力してください`,
  });

export const judgeConfigSchema = z
  .object({
    enabled: z.boolean(),
    evidence: z.enum(["photo", "text"]),
    criterion: boundedText(1, 200),
    selfImage: boundedText(1, 100),
    temperature: z.number().min(0).max(1.5),
    votes: z.union([z.literal(1), z.literal(3), z.literal(5)]),
  })
  .refine((c) => c.temperature !== 0 || c.votes === 1, {
    message: "温度が0の時は回数を1にしてください",
    path: ["votes"],
  });

const habitSchema = z.object({
  id: z.string(),
  kind: z.enum(["build", "replace"]),
  name: z.string().min(1).max(40),
  replacesText: z.string().optional(),
  purpose: z.string().max(200),
  unit: z.string().min(1).max(10),
  amount: z.number().int().positive(),
  minAmount: z.number().int().min(1),
  amountChangedOn: localDateSchema,
  schedule: z.object({
    days: z.array(z.number().int().min(0).max(6)).min(1),
    time: z.string().optional(),
    cue: z.string().optional(),
  }),
  place: z.string().min(1).max(40),
  how: z.string().max(80),
  commitmentNote: z.string().optional(),
  funNote: z.string().optional(),
  status: z.enum(["active", "graduated", "ended"]),
  startedOn: localDateSchema,
  endedOn: localDateSchema.optional(),
  endNote: z.string().optional(),
  createdAt: z.string(),
  judge: judgeConfigSchema.optional(),
});

const logSchema = z.object({
  id: z.string(),
  habitId: z.string(),
  date: localDateSchema,
  done: z.boolean(),
  amount: z.number().int().min(0),
  reasonTagIds: z.array(z.string()),
  memo: z.string().optional(),
  recordedAt: z.string(),
  judgementId: z.string().optional(),
});

const finalVerdictSchema = z.enum(["clear", "not_clear", "undecided"]);

const judgementSchema = z.object({
  id: z.string(),
  habitId: z.string(),
  date: localDateSchema,
  submittedAt: z.string(),
  status: z.enum(["sending", "queued", "running", "done", "error"]),
  configSnapshot: judgeConfigSchema,
  amountSnapshot: z.number().int().positive(),
  aiVerdict: finalVerdictSchema.optional(),
  userVerdict: z.enum(["clear", "not_clear"]).optional(),
  reason: z.string().optional(),
  reflection: z.string().optional(),
  votes: z
    .object({
      clear: z.number().int().min(0),
      notClear: z.number().int().min(0),
      unsure: z.number().int().min(0),
      invalid: z.number().int().min(0),
    })
    .optional(),
  errorCode: z.string().optional(),
  appliedVerdict: finalVerdictSchema.optional(),
  previousLog: logSchema.optional(),
});

const reasonTagSchema = z.object({
  id: z.string(),
  label: z.string().min(1).max(12),
  builtIn: z.boolean(),
  archived: z.boolean(),
});

const weeklyCheckSchema = z.object({
  id: z.string(),
  habitId: z.string(),
  weekStart: localDateSchema,
  automaticity: z.tuple([
    z.number().min(1).max(5),
    z.number().min(1).max(5),
    z.number().min(1).max(5),
    z.number().min(1).max(5),
  ]),
  review: z
    .object({
      stillUseful: z.number().min(1).max(5),
      wouldChooseAgain: z.boolean(),
      decision: z.enum(["continue", "reduce", "end"]),
    })
    .optional(),
  answeredAt: z.string(),
});

const countermeasureSchema = z.object({
  id: z.string(),
  habitId: z.string(),
  conditionKey: z.string(),
  conditionLabel: z.string(),
  action: z.string().min(1).max(80),
  createdOn: localDateSchema,
});

const settingsSchema = z.object({
  id: z.literal("singleton"),
  persona: z
    .enum(["regret", "optimist", "meaning", "selfblame", "notfun"])
    .optional(),
  showStreak: z.boolean(),
  lastExportAt: z.string().optional(),
  onboarded: z.boolean(),
  sound: z.boolean().optional(),
  haptics: z.boolean().optional(),
});

const commonFields = {
  app: z.literal("effort-system"),
  exportedAt: z.string(),
  habits: z.array(habitSchema),
  logs: z.array(logSchema),
  reasonTags: z.array(reasonTagSchema),
  weeklyChecks: z.array(weeklyCheckSchema),
  countermeasures: z.array(countermeasureSchema),
  settings: settingsSchema,
};

/**
 * 書き出しファイル。版2で judgements を足した(JUDGE_SPEC 8.6)。
 * 版を上げたのは、古いアプリが新しいファイルを読み、判定の記録を黙って捨てるのを防ぐため。
 * 読み込みは1と2の両方を受け付け、1の時は judgements を空とする
 */
export const exportDataSchema = z
  .discriminatedUnion("version", [
    z.object({ ...commonFields, version: z.literal(1) }),
    z.object({ ...commonFields, version: z.literal(2), judgements: z.array(judgementSchema) }),
  ])
  .transform((d) => ({ ...d, judgements: "judgements" in d ? d.judgements : [] }));

export type ExportData = z.infer<typeof exportDataSchema>;
