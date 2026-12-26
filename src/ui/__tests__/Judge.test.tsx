import { render, screen, waitFor, within } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { MemoryRouter, Route, Routes } from "react-router";
import { db } from "../../db/db";
import { applyJudgement } from "../../db/repo";
import { addDays, toLocalDate } from "../../domain/dates";
import { formatDateShort } from "../../domain/display";
import type { Habit, JudgeConfig, Judgement } from "../../domain/types";
import { BridgeContext } from "../../judge/bridgeContext";
import { judgeConfigForSave, judgeConfigValid, TEMPERATURE_ZERO_NOTE } from "../../judge/config";
import JudgeResult from "../components/JudgeResult";
import HabitEditPage from "../pages/HabitEditPage";
import HabitNewPage from "../pages/HabitNewPage";
import HomePage from "../pages/HomePage";
import BridgeUrlSettings from "../components/BridgeUrlSettings";
import { getBridgeUrl, setBridgeUrl } from "../../judge/bridgeUrl";

const today = () => toLocalDate(new Date());

const config: JudgeConfig = {
  enabled: true,
  evidence: "text",
  criterion: "床に物が落ちていない",
  selfImage: "部屋をすぐ使える状態に保てる人",
  temperature: 0.7,
  votes: 3,
};

function makeHabit(patch: Partial<Habit> = {}): Habit {
  return {
    id: "h1",
    kind: "build",
    name: "片付け",
    purpose: "",
    unit: "回",
    amount: 1,
    minAmount: 1,
    amountChangedOn: today(),
    schedule: { days: [0, 1, 2, 3, 4, 5, 6], time: "20:00" },
    place: "自宅",
    how: "",
    status: "active",
    startedOn: "2026-01-01",
    createdAt: "2026-01-01T00:00:00+09:00",
    ...patch,
  };
}

function makeJudgement(patch: Partial<Judgement> = {}): Judgement {
  return {
    id: "j1",
    habitId: "h1",
    date: today(),
    submittedAt: new Date().toISOString(),
    status: "done",
    configSnapshot: config,
    amountSnapshot: 1,
    aiVerdict: "clear",
    reason: "床に物が見えない",
    reflection: "床を空けて、すぐ使える部屋に近づきました。",
    votes: { clear: 2, notClear: 0, unsure: 0, invalid: 0 },
    ...patch,
  };
}

const withBridge = (ui: React.ReactNode, available: boolean) => (
  <BridgeContext.Provider
    value={{
      health: available ? { service: "effort-system-bridge", ollama: "ok", model: "m", modelAvailable: true } : undefined,
      unreachable: false,
    }}
  >
    {ui}
  </BridgeContext.Provider>
);

beforeEach(async () => {
  await db.settings.put({ id: "singleton", showStreak: true, onboarded: true, lastExportAt: new Date().toISOString() });
});
afterEach(async () => {
  await Promise.all([db.habits.clear(), db.logs.clear(), db.settings.clear(), db.judgements.clear(), db.reasonTags.clear()]);
});

describe("JudgeResult (8.3)", () => {
  it("なりたい自分 → 一言 → 判定と理由 → 票の内訳 の順に出す", () => {
    render(<JudgeResult judgement={makeJudgement()} />);
    const ids = Array.from(screen.getByTestId("judge-result").querySelectorAll("[data-testid]")).map((e) =>
      e.getAttribute("data-testid"),
    );
    expect(ids).toEqual(["judge-self-image", "judge-reflection", "judge-verdict", "judge-votes"]);
    // なりたい自分は判定の結果の中で一番大きく出す(デザインの見出し2 = 20px 太字)
    expect(screen.getByTestId("judge-self-image").className).toContain("text-h2");
    expect(screen.getByTestId("judge-votes").tagName).toBe("DETAILS");
  });

  it.each<[Judgement["aiVerdict"], string]>([
    ["clear", "できていました"],
    ["not_clear", "まだのようです"],
    ["undecided", "判断できませんでした"],
  ])("%s は「%s」と書き、「失敗」とは書かない", (verdict, label) => {
    render(<JudgeResult judgement={makeJudgement({ aiVerdict: verdict })} />);
    expect(screen.getByText(label)).toBeInTheDocument();
    expect(screen.getByTestId("judge-result").textContent).not.toContain("失敗");
  });

  it("一言が空なら欄を出さない", () => {
    render(<JudgeResult judgement={makeJudgement({ reflection: "" })} />);
    expect(screen.queryByTestId("judge-reflection")).toBeNull();
  });

  it("判定を自分で直すボタンは出さない(AIの判定だけで記録する)", () => {
    render(<JudgeResult judgement={makeJudgement()} />);
    expect(screen.queryByRole("button", { name: "できた" })).toBeNull();
    expect(screen.queryByRole("button", { name: "まだ" })).toBeNull();
  });
});

describe("HomePage と AI審判 (8.2, 8.4)", () => {
  const renderHome = (available: boolean) =>
    render(withBridge(<MemoryRouter><HomePage /></MemoryRouter>, available));

  it("AI審判を使わない習慣には、確認の欄を出さない", async () => {
    await db.habits.add(makeHabit());
    renderHome(true);
    await screen.findByRole("button", { name: "片付け やった" });
    expect(screen.queryByTestId("judge-panel")).toBeNull();
  });

  it("AI審判を使う習慣には「やった」を出さず、自分では記録できない", async () => {
    await db.habits.add(makeHabit({ judge: config }));
    renderHome(true);
    await screen.findByRole("button", { name: "AIに確認してもらう" });
    expect(screen.queryByRole("button", { name: /やった/ })).toBeNull();
  });

  it("bridge がなければ提出ボタンも「やった」も出さず、案内を出す", async () => {
    await db.habits.add(makeHabit({ judge: config }));
    renderHome(false);
    await screen.findByTestId("judge-panel");
    expect(screen.getByText(/この習慣はAIの確認で記録します/)).toBeInTheDocument();
    expect(screen.getByText(/設定でPCのアドレスを入れると使えます/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "AIに確認してもらう" })).toBeNull();
    expect(screen.queryByRole("button", { name: /やった/ })).toBeNull();
  });

  it("PCのアドレスを設定してあるのにつながらない時は、PCの状態を確かめるよう案内する", async () => {
    setBridgeUrl("https://my-pc.tail1234.ts.net");
    await db.habits.add(makeHabit({ judge: config }));
    renderHome(false);
    await screen.findByTestId("judge-panel");
    expect(screen.getByText(/PCにつながりません/)).toBeInTheDocument();
    localStorage.clear();
  });

  it("文章の習慣は「AIに確認してもらう」で文章を書く画面を開く", async () => {
    await db.habits.add(makeHabit({ judge: config }));
    const user = userEvent.setup();
    renderHome(true);
    await user.click(await screen.findByRole("button", { name: "AIに確認してもらう" }));
    expect(screen.getByLabelText("やったこと")).toBeInTheDocument();
  });

  it("写真の習慣は大きな撮影ボタンを出し、撮ると写真を確かめて送る画面を開く", async () => {
    await db.habits.add(makeHabit({ judge: { ...config, evidence: "photo" } }));
    const user = userEvent.setup();
    renderHome(true);
    const camera = await screen.findByRole("button", { name: "写真を撮って記録" });
    expect(camera.className).toContain("btn-primary");
    expect(screen.queryByRole("button", { name: "AIに確認してもらう" })).toBeNull();
    // 撮影ボタンはカメラを開く入力につながっている
    const input = screen.getByLabelText("写真") as HTMLInputElement;
    expect(input.getAttribute("capture")).toBe("environment");
    await user.upload(input, new File(["x"], "a.jpg", { type: "image/jpeg" }));
    expect(screen.getByRole("button", { name: "AIに送る" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "撮り直す" })).toBeInTheDocument();
  });

  it("AIが付けた記録は、取り消しも追加もできない", async () => {
    await db.habits.add(makeHabit({ judge: config }));
    await db.judgements.add(makeJudgement());
    await applyJudgement("j1", db);
    renderHome(true);
    await screen.findByText(/記録済み/);
    expect(screen.queryByRole("button", { name: "取り消す" })).toBeNull();
    expect(screen.queryByRole("button", { name: "追加で記録" })).toBeNull();
  });

  it("過去の記録を直す画面でも、AI審判を使う習慣は自分で記録できない", async () => {
    await db.habits.add(makeHabit({ judge: config }));
    const user = userEvent.setup();
    renderHome(true);
    await user.click(await screen.findByRole("button", { name: /過去の記録を直す/ }));
    await user.click(screen.getByRole("button", { name: formatDateShort(addDays(today(), -1)) }));
    expect(screen.queryByRole("button", { name: "やった" })).toBeNull();
    expect(screen.getByText("AIの確認で記録する習慣です")).toBeInTheDocument();
  });

  it("確認中の判定があれば「確認中」と出し、提出ボタンを出さない", async () => {
    await db.habits.add(makeHabit({ judge: config }));
    await db.judgements.add(makeJudgement({ status: "running", aiVerdict: undefined }));
    renderHome(true);
    const panel = await screen.findByTestId("judge-panel");
    await waitFor(() => expect(within(panel).getByText("確認中")).toBeInTheDocument());
    expect(within(panel).queryByRole("button", { name: /AIに確認してもらう/ })).toBeNull();
  });

  it("確認中の習慣について、「何があった?」と聞かない", async () => {
    await db.habits.add(makeHabit({ judge: config }));
    await db.judgements.add(makeJudgement({ date: addDays(today(), -1), status: "queued", aiVerdict: undefined }));
    renderHome(true);
    await screen.findByRole("button", { name: "AIに確認してもらう" });
    const prompts = screen.queryAllByText(/何があった/);
    // 確認中の昨日の分は出ない(2日前と3日前の分だけ)
    expect(prompts).toHaveLength(2);
  });

  it("今日の結果をカードに出す", async () => {
    await db.habits.add(makeHabit({ judge: config }));
    await db.judgements.add(makeJudgement());
    renderHome(true);
    expect(await screen.findByText("部屋をすぐ使える状態に保てる人")).toBeInTheDocument();
    expect(screen.getByText("できていました")).toBeInTheDocument();
  });
});

describe("HabitEditPage の AI審判の設定 (8.1)", () => {
  const renderEdit = () =>
    render(
      <MemoryRouter initialEntries={["/habits/h1/edit"]}>
        <Routes>
          <Route path="/habits/:id/edit" element={<HabitEditPage />} />
        </Routes>
      </MemoryRouter>,
    );

  it("初期値はオフで、オンにすると例と詳細設定が出る。温度0なら回数を1に固定する", async () => {
    await db.habits.add(makeHabit());
    const user = userEvent.setup();
    renderEdit();
    const toggle = await screen.findByRole("switch", { name: "AIに確認してもらう" });
    expect(toggle).not.toBeChecked();
    expect(screen.queryByLabelText("クリア条件")).toBeNull();

    await user.click(toggle);
    expect(screen.getByText(/良い例「床に物が落ちていない」、悪い例「部屋がきれい」/)).toBeInTheDocument();
    // 条件と自分像がないまま保存を押すと、見出しの隣に理由が出て、保存しない
    await user.click(screen.getByRole("button", { name: "保存する" }));
    expect(screen.getAllByRole("alert").map((a) => a.textContent)).toEqual(["入力してください", "入力してください"]);
    expect((await db.habits.get("h1"))?.judge).toBeUndefined();
    await user.type(screen.getByLabelText(/^クリア条件/), "床に物が落ちていない");
    await user.type(screen.getByLabelText(/^なりたい自分/), "部屋をすぐ使える状態に保てる人");
    expect(screen.queryAllByRole("alert")).toHaveLength(0);

    const temp = screen.getByLabelText("温度(0〜1.5)");
    await user.clear(temp);
    await user.type(temp, "0");
    expect(screen.getByLabelText("確認する回数")).toBeDisabled();
    expect((screen.getByLabelText("確認する回数") as HTMLSelectElement).value).toBe("1");
    expect(screen.getByText(TEMPERATURE_ZERO_NOTE)).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "保存する" }));
    await waitFor(async () =>
      expect((await db.habits.get("h1"))?.judge).toEqual({
        enabled: true,
        evidence: "photo",
        criterion: "床に物が落ちていない",
        selfImage: "部屋をすぐ使える状態に保てる人",
        temperature: 0,
        votes: 1,
      }),
    );
  });
});

describe("設定の確認と保存", () => {
  it("オフなら中身がなくても保存でき、足りない設定は残さない", () => {
    const off = { ...config, enabled: false, criterion: "" };
    expect(judgeConfigValid(off)).toBe(true);
    expect(judgeConfigForSave(off)).toBeUndefined();
    expect(judgeConfigForSave({ ...config, enabled: false })).toEqual({ ...config, enabled: false });
  });

  it("オンなら条件と自分像が必要。前後の空白を除いて保存する", () => {
    expect(judgeConfigValid({ ...config, criterion: "  " })).toBe(false);
    expect(judgeConfigValid({ ...config, selfImage: "あ".repeat(101) })).toBe(false);
    expect(judgeConfigForSave({ ...config, criterion: " 床 " })?.criterion).toBe("床");
  });

  it("使わない習慣はそのまま(undefined)", () => {
    expect(judgeConfigValid(undefined)).toBe(true);
    expect(judgeConfigForSave(undefined)).toBeUndefined();
  });
});

describe("HabitNewPage の AI審判の設定", () => {
  const renderNew = () =>
    render(
      <MemoryRouter initialEntries={["/habits/new"]}>
        <Routes>
          <Route path="/habits/new" element={<HabitNewPage />} />
          <Route path="/" element={<p>home</p>} />
        </Routes>
      </MemoryRouter>,
    );

  // 手順1〜3を埋めて、4つ目(確認)まで進む
  const fillToConfirm = async (user: ReturnType<typeof userEvent.setup>) => {
    renderNew();
    await user.click(screen.getByRole("button", { name: "次へ" }));
    await user.type(screen.getByPlaceholderText("例: ランニング"), "片付け");
    await user.type(screen.getByPlaceholderText("例: 分"), "回");
    const [amount, min] = screen.getAllByRole("spinbutton");
    await user.type(amount!, "1");
    await user.type(min!, "1");
    await user.click(screen.getByRole("button", { name: "次へ" }));
    await user.click(screen.getByRole("button", { name: "月曜日" }));
    await user.type(screen.getByPlaceholderText("例: 夕食"), "夕食");
    await user.type(screen.getByPlaceholderText("例: 近所の公園"), "自宅");
    await user.click(screen.getByRole("button", { name: "次へ" }));
    expect(screen.getByText("4/4")).toBeInTheDocument();
  };

  it("手順は4つのまま。確認の手順で、初期値オフのまま始めると judge を持たない", async () => {
    const user = userEvent.setup();
    await fillToConfirm(user);
    const toggle = screen.getByRole("switch", { name: "AIに確認してもらう" });
    expect(toggle).not.toBeChecked();
    await user.click(screen.getByRole("button", { name: "この内容で始める" }));
    await waitFor(async () => expect(await db.habits.count()).toBe(1));
    expect((await db.habits.toArray())[0]?.judge).toBeUndefined();
  });

  it("オンにすると条件と自分像が必要になり、入れて始めると設定が保存される", async () => {
    const user = userEvent.setup();
    await fillToConfirm(user);
    await user.click(screen.getByRole("switch", { name: "AIに確認してもらう" }));
    await user.click(screen.getByRole("button", { name: "この内容で始める" }));
    expect(await db.habits.count()).toBe(0);
    expect(screen.getAllByRole("alert")).toHaveLength(2);
    await user.type(screen.getByLabelText(/^クリア条件/), " 机の上に空き缶がない ");
    await user.type(screen.getByLabelText(/^なりたい自分/), "片付いた机で作業できる人");
    await user.click(screen.getByRole("button", { name: "この内容で始める" }));
    await waitFor(async () => expect(await db.habits.count()).toBe(1));
    expect((await db.habits.toArray())[0]?.judge).toEqual({
      enabled: true,
      evidence: "photo",
      criterion: "机の上に空き缶がない",
      selfImage: "片付いた机で作業できる人",
      temperature: 0.7,
      votes: 3,
    });
  });
});

describe("設定画面の PC(bridge)のアドレス", () => {
  afterEach(() => localStorage.clear());

  it("ホスト名だけ入れても https のアドレスにそろえて保存し、消すこともできる", async () => {
    const user = userEvent.setup();
    render(<BridgeUrlSettings />);
    await user.type(screen.getByLabelText("PCのアドレス"), "My-PC.tail1234.ts.net");
    await user.click(screen.getByRole("button", { name: "保存" }));
    expect(getBridgeUrl()).toBe("https://my-pc.tail1234.ts.net");
    expect(screen.getByLabelText("PCのアドレス")).toHaveValue("https://my-pc.tail1234.ts.net");
    await user.click(screen.getByRole("button", { name: "消す" }));
    expect(getBridgeUrl()).toBeUndefined();
  });

  it("https でないアドレスは保存せず、理由を出す", async () => {
    const user = userEvent.setup();
    render(<BridgeUrlSettings />);
    await user.type(screen.getByLabelText("PCのアドレス"), "http://my-pc.tail1234.ts.net");
    await user.click(screen.getByRole("button", { name: "保存" }));
    expect(getBridgeUrl()).toBeUndefined();
    expect(screen.getByRole("alert")).toHaveTextContent("https");
  });
});
