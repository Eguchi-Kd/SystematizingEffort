import { render, screen, waitFor } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { MemoryRouter, Route, Routes } from "react-router";
import { db } from "../../db/db";
import { toLocalDate, weekStartOf } from "../../domain/dates";
import type { Habit } from "../../domain/types";
import OnboardingPage from "../pages/OnboardingPage";
import WeeklyCheckPage from "../pages/WeeklyCheckPage";

function today(): string {
  return toLocalDate(new Date());
}

function habit(id: string, name: string): Habit {
  return {
    id,
    kind: "build",
    name,
    purpose: "健康",
    unit: "分",
    amount: 10,
    minAmount: 5,
    amountChangedOn: today(),
    schedule: { days: [0, 1, 2, 3, 4, 5, 6], time: "20:00" },
    place: "自宅",
    how: "",
    status: "active",
    startedOn: today(),
    createdAt: new Date().toISOString(),
  };
}

/** 今の問いで答えを選ぶ。最後の問いでなければ、自動で次の問いに進むのを待つ */
async function answer(user: ReturnType<typeof userEvent.setup>, name: string, last: boolean) {
  const bar = await screen.findByRole("progressbar");
  const before = bar.getAttribute("aria-valuenow");
  await user.click(screen.getByRole("radio", { name }));
  if (!last) {
    await waitFor(() => expect(screen.getByRole("progressbar").getAttribute("aria-valuenow")).not.toBe(before));
  }
}

function renderAt(path: string, element: React.ReactNode) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path={path} element={element} />
        <Route path="/" element={<p>ホーム画面</p>} />
      </Routes>
    </MemoryRouter>,
  );
}

beforeEach(async () => {
  await db.settings.put({ id: "singleton", showStreak: true, onboarded: false });
});

afterEach(async () => {
  await db.settings.clear();
  await db.habits.clear();
  await db.weeklyChecks.clear();
  await db.logs.clear();
});

describe("初回のタイプ診断", () => {
  it("5問に答えると、いちばん点の高いタイプを保存してホームへ進む", async () => {
    const user = userEvent.setup();
    renderAt("/onboarding", <OnboardingPage />);
    // 3問目(意味タイプ)だけ5、ほかは1
    await user.click(await screen.findByRole("button", { name: "始める" }));
    const answers = [1, 1, 5, 1, 1];
    for (const [i, score] of answers.entries()) {
      await answer(user, String(score), i === answers.length - 1);
    }
    await user.click(await screen.findByRole("button", { name: "診断する" }));
    await screen.findByText("ホーム画面");
    const settings = await db.settings.get("singleton");
    expect(settings).toMatchObject({ persona: "meaning", onboarded: true });
  });

  it("スキップすると、タイプなしで始められる", async () => {
    const user = userEvent.setup();
    renderAt("/onboarding", <OnboardingPage />);
    await user.click(await screen.findByRole("button", { name: "スキップ" }));
    await screen.findByText("ホーム画面");
    const settings = await db.settings.get("singleton");
    expect(settings?.onboarded).toBe(true);
    expect(settings?.persona).toBeUndefined();
  });
});

describe("週次チェック", () => {
  it("習慣ごとに自動化の4問に答えて記録し、全部終わると完了を出す", async () => {
    await db.habits.bulkAdd([habit("h1", "読書"), habit("h2", "散歩")]);
    const user = userEvent.setup();
    renderAt("/weekly", <WeeklyCheckPage />);

    for (let h = 0; h < 2; h++) {
      for (let q = 0; q < 4; q++) {
        await answer(user, "4", q === 3);
      }
      await user.click(await screen.findByRole("button", { name: "記録する" }));
    }
    expect(await screen.findByText("今週のチェックは完了しています")).toBeInTheDocument();
    const checks = await db.weeklyChecks.toArray();
    expect(checks).toHaveLength(2);
    expect(checks.every((c) => c.weekStart === weekStartOf(today()))).toBe(true);
    expect(checks.every((c) => c.automaticity.join() === "4,4,4,4")).toBe(true);
  });

  it("答える習慣がなければ、完了とホームに戻るボタンを出す", async () => {
    renderAt("/weekly", <WeeklyCheckPage />);
    expect(await screen.findByText("今週のチェックは完了しています")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "ホームに戻る" })).toBeInTheDocument();
  });
});

describe("週次チェックの記録で帯が出る", () => {
  it("記録すると「記録しました」の帯が出る", async () => {
    await db.habits.add(habit("h1", "読書"));
    const { RecordedProvider } = await import("../feedback/RecordedProvider");
    const user = userEvent.setup();
    render(
      <RecordedProvider>
        <MemoryRouter initialEntries={["/weekly"]}>
          <Routes>
            <Route path="/weekly" element={<WeeklyCheckPage />} />
          </Routes>
        </MemoryRouter>
      </RecordedProvider>,
    );
    for (let q = 0; q < 4; q++) await answer(user, "3", q === 3);
    await user.click(await screen.findByRole("button", { name: "記録する" }));
    await waitFor(() => expect(screen.getByTestId("recorded-strip")).toHaveTextContent("記録しました"));
  });
});
