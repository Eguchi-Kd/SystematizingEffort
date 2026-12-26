import { render, screen, waitFor } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { BrowserRouter } from "react-router";
import { db } from "../../db/db";
import SettingsPage from "../pages/SettingsPage";

beforeEach(async () => {
  await db.settings.put({ id: "singleton", showStreak: true, onboarded: true });
});

afterEach(async () => {
  await db.settings.clear();
});

describe("設定画面の音と振動", () => {
  it("既定はどちらもオンで、押すとオフになり、もう一度押すとオンに戻る", async () => {
    const user = userEvent.setup();
    render(
      <BrowserRouter>
        <SettingsPage />
      </BrowserRouter>,
    );
    const sound = await screen.findByRole("switch", { name: "記録した時の音" });
    const haptics = screen.getByRole("switch", { name: "記録した時の振動" });
    expect(sound).toHaveAttribute("aria-checked", "true");
    expect(haptics).toHaveAttribute("aria-checked", "true");

    await user.click(sound);
    await waitFor(async () => expect((await db.settings.get("singleton"))?.sound).toBe(false));
    await waitFor(() => expect(sound).toHaveAttribute("aria-checked", "false"));

    await user.click(haptics);
    await waitFor(async () => expect((await db.settings.get("singleton"))?.haptics).toBe(false));

    await user.click(sound);
    await waitFor(async () => expect((await db.settings.get("singleton"))?.sound).toBe(true));
  });
});
