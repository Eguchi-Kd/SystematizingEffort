import { render, screen, waitFor } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { describe, expect, it, beforeEach, afterEach } from "vitest";
import { BrowserRouter } from "react-router";
import { toLocalDate, weekStartOf } from "../../domain/dates";
import { db } from "../../db/db";
import type { Habit } from "../../domain/types";
import HomePage from "../pages/HomePage";

function todayStr(): string {
  return toLocalDate(new Date());
}

const DAY_INDEX = new Date().getDay();

function makeHabitScheduledToday(): Habit {
  return {
    id: "h-test",
    kind: "build",
    name: "テスト習慣",
    purpose: "",
    unit: "分",
    amount: 10,
    minAmount: 5,
    amountChangedOn: todayStr(),
    schedule: { days: [DAY_INDEX], time: "20:00" },
    place: "自宅",
    how: "",
    status: "active",
    startedOn: "2026-01-01",
    createdAt: "2026-01-01T00:00:00+09:00",
  };
}

beforeEach(async () => {
  await db.settings.put({
    id: "singleton",
    showStreak: true,
    onboarded: false,
  });
});

afterEach(async () => {
  await db.habits.clear();
  await db.logs.clear();
  await db.settings.clear();
  await db.reasonTags.clear();
  await db.weeklyChecks.clear();
});

describe("HomePage", () => {
  it("「やった」をクリックすると「記録済み」に変わる", async () => {
    const habit = makeHabitScheduledToday();
    await db.habits.add(habit);

    const user = userEvent.setup();
    render(
      <BrowserRouter>
        <HomePage />
      </BrowserRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText("テスト習慣")).toBeInTheDocument();
    });

    const doneButton = screen.getByRole("button", { name: /やった/ });
    expect(doneButton).toBeInTheDocument();

    await user.click(doneButton);

    await waitFor(() => {
      expect(screen.getByText(/記録済み/)).toBeInTheDocument();
    });

    expect(screen.getByText(/取り消す/)).toBeInTheDocument();
  });

  it("習慣がないときは「最初の習慣をつくる」が表示される", async () => {
    render(
      <BrowserRouter>
        <HomePage />
      </BrowserRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText("最初の習慣をつくる")).toBeInTheDocument();
    });
  });
});

describe("HomePage の道", () => {
  function habitNamed(id: string, name: string): Habit {
    // 開始日を今日にして、過去の日の「何があった?」が道の先頭に来ないようにする
    return { ...makeHabitScheduledToday(), id, name, startedOn: todayStr() };
  }

  it("まだ済んでいない最初の1つだけが広がり(next)、記録すると次が広がる", async () => {
    await db.habits.bulkAdd([habitNamed("h1", "一番目"), habitNamed("h2", "二番目")]);
    // 金〜日曜は「今週のチェック」が道の先頭に来るので、答えたことにして曜日に左右されないようにする
    const weekStart = weekStartOf(todayStr());
    await db.weeklyChecks.bulkAdd(
      ["h1", "h2"].map((habitId) => ({
        id: `wc-${habitId}`,
        habitId,
        weekStart,
        automaticity: [3, 3, 3, 3] as [number, number, number, number],
        answeredAt: new Date().toISOString(),
      })),
    );
    const user = userEvent.setup();
    render(
      <BrowserRouter>
        <HomePage />
      </BrowserRouter>,
    );
    await waitFor(() => expect(screen.getAllByTestId("path-habit")).toHaveLength(2));
    const states = () => screen.getAllByTestId("path-habit").map((n) => n.getAttribute("data-state"));
    expect(states().filter((s) => s === "next")).toHaveLength(1);

    const firstName = screen.getAllByTestId("path-habit")[0].textContent ?? "";
    const first = firstName.includes("一番目") ? "一番目" : "二番目";
    await user.click(screen.getByRole("button", { name: `${first} やった` }));
    await waitFor(() => expect(states()).toEqual(["done", "next"]));
  });

  it("記録すると「記録しました」の帯が出る(RecordedProvider の中)", async () => {
    await db.habits.add(makeHabitScheduledToday());
    const { RecordedProvider } = await import("../feedback/RecordedProvider");
    const user = userEvent.setup();
    render(
      <RecordedProvider>
        <BrowserRouter>
          <HomePage />
        </BrowserRouter>
      </RecordedProvider>,
    );
    await user.click(await screen.findByRole("button", { name: "テスト習慣 やった" }));
    expect(await screen.findByTestId("recorded-strip")).toHaveTextContent("記録しました");
  });

  it("習慣が1つもない時は、案内役と「最初の習慣をつくる」だけを出す", async () => {
    render(
      <BrowserRouter>
        <HomePage />
      </BrowserRouter>,
    );
    expect(await screen.findByText("最初の習慣をつくる")).toBeInTheDocument();
    expect(screen.getByTestId("mascot")).toHaveAttribute("data-pose", "point");
  });
});
