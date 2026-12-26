import { render, screen, waitFor } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { afterEach, describe, expect, it } from "vitest";
import { MemoryRouter, Route, Routes } from "react-router";
import { db } from "../../db/db";
import HabitNewPage from "../pages/HabitNewPage";

const renderNew = () =>
  render(
    <MemoryRouter initialEntries={["/habits/new"]}>
      <Routes>
        <Route path="/habits/new" element={<HabitNewPage />} />
        <Route path="/" element={<p>home</p>} />
      </Routes>
    </MemoryRouter>,
  );

afterEach(async () => {
  await Promise.all([db.habits.clear(), db.settings.clear()]);
});

describe("HabitNewPage", () => {
  it("次へ進めない時は、理由を出す。直すと理由が消えて進める", async () => {
    const user = userEvent.setup();
    renderNew();
    await user.click(screen.getByRole("button", { name: "次へ" }));
    const blockers = screen.getByTestId("blockers");
    expect(blockers).toHaveTextContent("何をするかを入れてください");
    expect(blockers).toHaveTextContent("1回の量を1以上にしてください");
    expect(screen.getByRole("button", { name: "次へ" })).toBeDisabled();

    await user.type(screen.getByPlaceholderText("例: ランニング"), "読書");
    expect(screen.getByTestId("blockers")).not.toHaveTextContent("何をするかを入れてください");
    await user.type(screen.getByPlaceholderText("例: 分"), "ページ");
    await user.type(screen.getByPlaceholderText("例: 10"), "10");
    await user.type(screen.getByPlaceholderText("例: 3"), "1");
    expect(screen.queryByTestId("blockers")).toBeNull();
    expect(screen.getByRole("button", { name: "次へ" })).toBeEnabled();
  });

  it("絶対にできる量が空のうちは「まず0から」を出さない", async () => {
    const user = userEvent.setup();
    renderNew();
    await user.click(screen.getByRole("button", { name: "次へ" }));
    await user.type(screen.getByPlaceholderText("例: 10"), "10");
    expect(screen.queryByText(/から始めませんか/)).toBeNull();
  });

  it("入力した内容が、文としてその場で見える。きっかけは「名詞＋の後/の前」でつなぐ", async () => {
    const user = userEvent.setup();
    renderNew();
    await user.click(screen.getByRole("button", { name: "次へ" }));
    await user.type(screen.getByPlaceholderText("例: ランニング"), "読書");
    await user.type(screen.getByPlaceholderText("例: 10"), "10");
    await user.type(screen.getByPlaceholderText("例: 分"), "ページ");
    await user.type(screen.getByPlaceholderText("例: 3"), "1");
    expect(screen.getByTestId("intention-preview")).toHaveTextContent("…の…に、…で、読書を10ページ");

    await user.click(screen.getByRole("button", { name: "次へ" }));
    await user.click(screen.getByRole("button", { name: "月曜日" }));
    await user.type(screen.getByPlaceholderText("例: 夕食"), "歯みがき");
    await user.selectOptions(screen.getByLabelText("きっかけの前か後か"), "の前");
    await user.type(screen.getByPlaceholderText("例: 近所の公園"), "寝室");
    await user.type(screen.getByPlaceholderText("例: 音楽を聴きながら"), "タイマーを使って");
    expect(screen.getByTestId("intention-preview")).toHaveTextContent(
      "月曜の歯みがきの前に、寝室で、タイマーを使って、読書を10ページ",
    );

    await user.click(screen.getByRole("button", { name: "次へ" }));
    await user.click(screen.getByRole("button", { name: "この内容で始める" }));
    await waitFor(async () => expect(await db.habits.count()).toBe(1));
    expect((await db.habits.toArray())[0]?.schedule).toEqual({ days: [1], cue: "歯みがきの前" });
  });
});
