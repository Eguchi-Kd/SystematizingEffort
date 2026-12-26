import { render, screen, waitFor } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { db } from "./db/db";
import App from "./App";

beforeEach(async () => {
  // 前のテストの後片付けで設定が消えると、アプリは /onboarding へ移る。その場所を次のテストに持ち込まない
  window.history.pushState({}, "", "/");
  await db.settings.put({
    id: "singleton",
    showStreak: true,
    onboarded: true,
  });
});

afterEach(async () => {
  await db.habits.clear();
  await db.logs.clear();
  await db.settings.clear();
  await db.reasonTags.clear();
  await db.weeklyChecks.clear();
  await db.countermeasures.clear();
});

describe("App", () => {
  it("4つのタブが表示される", async () => {
    render(<App />);
    await waitFor(() => {
      expect(screen.getByRole("link", { name: "ホーム" })).toBeInTheDocument();
    });
    const nav = screen.getByRole("navigation", {
      name: "メインナビゲーション",
    });
    expect(nav).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "ホーム" })).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "振り返り" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "習慣" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "設定" })).toBeInTheDocument();
  });

  it("タブをクリックすると画面が切り替わる", async () => {
    const user = userEvent.setup();
    render(<App />);

    await user.click(screen.getByRole("link", { name: "習慣" }));
    await waitFor(() => {
      expect(
        screen.getByRole("heading", { name: "習慣" }),
      ).toBeInTheDocument();
    });

    await user.click(screen.getByRole("link", { name: "設定" }));
    await waitFor(() => {
      expect(
        screen.getByRole("heading", { name: "設定" }),
      ).toBeInTheDocument();
    });

    await user.click(screen.getByRole("link", { name: "振り返り" }));
    await waitFor(() => {
      expect(
        screen.getByRole("heading", { name: "振り返り" }),
      ).toBeInTheDocument();
    });

    await user.click(screen.getByRole("link", { name: "ホーム" }));
    await waitFor(() => {
      expect(screen.getByText("最初の習慣をつくる")).toBeInTheDocument();
    });
  });
});

describe("レッスン形式の画面では下部タブを隠す", () => {
  afterEach(() => {
    window.history.pushState({}, "", "/");
  });

  it.each(["/habits/new", "/weekly"])("%s では下部タブを出さない(下に固定の主ボタンを隠さないため)", async (path) => {
    window.history.pushState({}, "", path);
    render(<App />);
    await screen.findByTestId("lesson-shell").catch(() => screen.findByText("今週のチェックは完了しています"));
    expect(screen.queryByRole("navigation", { name: "メインナビゲーション" })).not.toBeInTheDocument();
  });

  it("ホームでは下部タブを出す", async () => {
    window.history.pushState({}, "", "/");
    render(<App />);
    expect(await screen.findByRole("navigation", { name: "メインナビゲーション" })).toBeInTheDocument();
  });
});
