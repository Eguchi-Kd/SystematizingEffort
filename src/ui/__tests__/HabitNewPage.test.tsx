import { render, screen, waitFor, within } from "@testing-library/react";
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
  it("未入力のまま「次へ」を押した時から、項目の見出しの隣に赤い字で理由を出す。直すと消えて進める", async () => {
    const user = userEvent.setup();
    renderNew();
    await user.click(screen.getByRole("button", { name: "次へ" }));
    // 押す前は出さない
    expect(screen.queryAllByRole("alert")).toHaveLength(0);
    await user.click(screen.getByRole("button", { name: "次へ" }));
    const nameLabel = screen.getByText("何を").closest("label")!;
    expect(nameLabel).toHaveTextContent("何を入力してください");
    expect(within(nameLabel).getByRole("alert").className).toContain("text-danger");
    expect(screen.getByText("1回の量").closest("label")).toHaveTextContent("1以上にしてください");
    expect(screen.getByText("何を、どれだけやりますか?")).toBeInTheDocument();

    await user.type(screen.getByPlaceholderText("例: ランニング"), "読書");
    expect(screen.getByText("何を").closest("label")).not.toHaveTextContent("入力してください");
    await user.type(screen.getByPlaceholderText("例: 分"), "ページ");
    await user.type(screen.getByPlaceholderText("例: 10"), "10");
    await user.type(screen.getByPlaceholderText("例: 3"), "1");
    expect(screen.queryAllByRole("alert")).toHaveLength(0);
    await user.click(screen.getByRole("button", { name: "次へ" }));
    expect(screen.getByText("いつ、どこでやりますか?")).toBeInTheDocument();
    // 次の手順では、押すまで理由を出さない
    expect(screen.queryAllByRole("alert")).toHaveLength(0);
  });

  it("「何を、どれだけやりますか?」では、文を出さない", async () => {
    const user = userEvent.setup();
    renderNew();
    await user.click(screen.getByRole("button", { name: "次へ" }));
    expect(screen.queryByTestId("intention-preview")).toBeNull();
  });

  it("絶対にできる量が空のうちは「まず0から」を出さない", async () => {
    const user = userEvent.setup();
    renderNew();
    await user.click(screen.getByRole("button", { name: "次へ" }));
    await user.type(screen.getByPlaceholderText("例: 10"), "10");
    expect(screen.queryByText(/から始めませんか/)).toBeNull();
  });

  it("手順3では、入力した内容が文としてその場で見える。まだの所は例で埋め、任意のやり方は入れるまで出さない", async () => {
    const user = userEvent.setup();
    renderNew();
    await user.click(screen.getByRole("button", { name: "次へ" }));
    await user.type(screen.getByPlaceholderText("例: ランニング"), "読書");
    await user.type(screen.getByPlaceholderText("例: 10"), "10");
    await user.type(screen.getByPlaceholderText("例: 分"), "ページ");
    await user.type(screen.getByPlaceholderText("例: 3"), "1");
    await user.click(screen.getByRole("button", { name: "次へ" }));

    const preview = screen.getByTestId("intention-preview");
    expect(preview).toHaveTextContent("毎日の夕食の後に近所の公園で、読書を10ページ");
    expect(screen.queryByText("できあがる文")).toBeNull();

    await user.click(screen.getByRole("button", { name: "月曜日" }));
    await user.type(screen.getByPlaceholderText("例: 夕食"), "歯みがき");
    await user.selectOptions(screen.getByLabelText("きっかけの前か後か"), "の前");
    await user.type(screen.getByPlaceholderText("例: 近所の公園"), "寝室");
    await user.type(screen.getByPlaceholderText("例: 音楽を聴きながら"), "タイマーを使って");
    expect(screen.getByTestId("intention-preview")).toHaveTextContent(
      "月曜の歯みがきの前に寝室で、タイマーを使って読書を10ページ",
    );

    await user.click(screen.getByRole("button", { name: "次へ" }));
    await user.click(screen.getByRole("button", { name: "この内容で始める" }));
    await waitFor(async () => expect(await db.habits.count()).toBe(1));
    expect((await db.habits.toArray())[0]?.schedule).toEqual({ days: [1], cue: "歯みがきの前" });
  });
});
