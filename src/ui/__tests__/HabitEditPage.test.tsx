import { render, screen, waitFor } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { afterEach, describe, expect, it } from "vitest";
import { MemoryRouter, Route, Routes } from "react-router";
import { db } from "../../db/db";
import type { Habit } from "../../domain/types";
import HabitEditPage from "../pages/HabitEditPage";

const habit: Habit = {
  id: "h1",
  kind: "build",
  name: "読書",
  purpose: "",
  unit: "ページ",
  amount: 10,
  minAmount: 1,
  amountChangedOn: "2026-10-05",
  schedule: { days: [1], cue: "起きたら" },
  place: "寝室",
  how: "",
  status: "active",
  startedOn: "2026-10-05",
  createdAt: "2026-10-05T00:00:00+09:00",
};

const renderEdit = () =>
  render(
    <MemoryRouter initialEntries={["/habits/h1/edit"]}>
      <Routes>
        <Route path="/habits/:id/edit" element={<HabitEditPage />} />
        <Route path="/habits" element={<p>habits list</p>} />
      </Routes>
    </MemoryRouter>,
  );

afterEach(async () => {
  await Promise.all([db.habits.clear(), db.logs.clear()]);
});

describe("HabitEditPage", () => {
  it("足りないまま保存を押すと、その項目の見出しの隣に赤い字で理由を出し、保存しない", async () => {
    await db.habits.add(habit);
    const user = userEvent.setup();
    renderEdit();
    const place = await screen.findByPlaceholderText("例: 近所の公園");
    await user.clear(place);
    // 押す前は出さない
    expect(screen.queryByRole("alert")).toBeNull();
    await user.click(screen.getByRole("button", { name: "保存する" }));
    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent("入力してください");
    expect(alert.className).toContain("text-danger");
    expect(alert.closest("label")).toHaveTextContent(/^場所/);
    expect((await db.habits.get("h1"))?.place).toBe("寝室");
    await user.type(place, "居間");
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("削除は確認してから行い、記録も消えて一覧に戻る", async () => {
    await db.habits.add(habit);
    await db.logs.add({ id: "l1", habitId: "h1", date: "2026-10-05", done: true, amount: 10, reasonTagIds: [], recordedAt: "2026-10-05T12:00:00+09:00" });
    const user = userEvent.setup();
    renderEdit();
    await user.click(await screen.findByRole("button", { name: "この習慣を削除" }));
    expect(screen.getByText(/元に戻せません/)).toBeInTheDocument();
    // やめると何も消えない
    await user.click(screen.getByRole("button", { name: "やめる" }));
    expect(await db.habits.count()).toBe(1);

    await user.click(screen.getByRole("button", { name: "この習慣を削除" }));
    await user.click(screen.getByRole("button", { name: "削除する" }));
    expect(await screen.findByText("habits list")).toBeInTheDocument();
    expect(await db.habits.count()).toBe(0);
    expect(await db.logs.count()).toBe(0);
  });

  it("以前の版で自由に書いたきっかけは、そのまま残る", async () => {
    await db.habits.add(habit);
    renderEdit();
    expect(await screen.findByTestId("intention-preview")).toHaveTextContent("月曜の起きたらに寝室で、読書を10ページ");
    expect(screen.getByPlaceholderText("例: 夕食")).toHaveValue("起きたら");
  });

  it("きっかけを名詞＋「の後」に直して保存できる", async () => {
    await db.habits.add(habit);
    const user = userEvent.setup();
    renderEdit();
    const cue = await screen.findByPlaceholderText("例: 夕食");
    await user.clear(cue);
    await user.type(cue, "起床");
    await user.selectOptions(screen.getByLabelText("きっかけの前か後か"), "の後");
    await user.click(screen.getByRole("button", { name: "保存する" }));
    await waitFor(async () => expect((await db.habits.get("h1"))?.schedule.cue).toBe("起床の後"));
  });
});
