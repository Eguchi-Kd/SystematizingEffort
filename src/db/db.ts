import Dexie, { type EntityTable } from "dexie";
import type {
  Countermeasure,
  Habit,
  Judgement,
  Log,
  ReasonTag,
  Settings,
  WeeklyCheck,
} from "../domain/types";

export class AppDatabase extends Dexie {
  habits!: EntityTable<Habit, "id">;
  logs!: EntityTable<Log, "id">;
  reasonTags!: EntityTable<ReasonTag, "id">;
  weeklyChecks!: EntityTable<WeeklyCheck, "id">;
  countermeasures!: EntityTable<Countermeasure, "id">;
  settings!: EntityTable<Settings, "id">;
  judgements!: EntityTable<Judgement, "id">;

  constructor(name = "effort-system") {
    super(name);
    this.version(1).stores({
      habits: "id, status, startedOn",
      logs: "id, habitId, date, &[habitId+date]",
      reasonTags: "id",
      weeklyChecks: "id, habitId, weekStart, &[habitId+weekStart]",
      countermeasures: "id, habitId",
      settings: "id",
    });
    // 版2: AI審判の判定の記録を足す(JUDGE_SPEC 8.6)。版1の定義は消さない
    this.version(2).stores({
      judgements: "id, habitId, date, status",
    });
  }
}

export const db = new AppDatabase();
