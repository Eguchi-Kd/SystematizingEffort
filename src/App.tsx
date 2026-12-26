import { useEffect } from "react";
import { BrowserRouter, Navigate, Route, Routes, useLocation } from "react-router";
import { useLiveQuery } from "dexie-react-hooks";
import { db } from "./db/db";
import { initializeApp } from "./db/init";
import { BridgeProvider } from "./judge/BridgeProvider";
import BottomNav from "./ui/components/BottomNav";
import { RecordedProvider } from "./ui/feedback/RecordedProvider";
import HabitDetailPage from "./ui/pages/HabitDetailPage";
import HabitEditPage from "./ui/pages/HabitEditPage";
import HabitNewPage from "./ui/pages/HabitNewPage";
import HabitsPage from "./ui/pages/HabitsPage";
import HomePage from "./ui/pages/HomePage";
import OnboardingPage from "./ui/pages/OnboardingPage";
import ReviewPage from "./ui/pages/ReviewPage";
import SettingsPage from "./ui/pages/SettingsPage";
import WeeklyCheckPage from "./ui/pages/WeeklyCheckPage";

// レッスン形式(1画面1問、下に固定の主ボタン)の画面。下部タブがボタンを隠すので出さない
const LESSON_PATHS = ["/habits/new", "/weekly", "/onboarding"];

function NavUnlessLesson() {
  const { pathname } = useLocation();
  if (LESSON_PATHS.some((p) => pathname === p || pathname.startsWith(`${p}/`))) return null;
  return <BottomNav />;
}

export default function App() {
  useEffect(() => {
    initializeApp();
    // 見本データは全データを確認なしで置き換えるので、開発時(npm run dev)だけ動かす。
    // 本番ビルドでは import.meta.env.DEV が false になり、seedDemo もビルドから外れる
    if (import.meta.env.DEV && window.location.search.includes("seed=demo")) {
      import("./db/seedDemo").then((m) => m.seedDemo());
    }
  }, []);

  const settings = useLiveQuery(() => db.settings.get("singleton"));
  const needsOnboarding = settings !== undefined && !settings?.onboarded;

  return (
    <BridgeProvider>
      <RecordedProvider>
      <BrowserRouter basename={import.meta.env.BASE_URL}>
        <div className="mx-auto min-h-dvh max-w-lg pb-16">
          <Routes>
            {needsOnboarding ? (
              <>
                <Route path="/onboarding" element={<OnboardingPage />} />
                <Route
                  path="*"
                  element={<Navigate to="/onboarding" replace />}
                />
              </>
            ) : (
              <>
                <Route path="/" element={<HomePage />} />
                <Route path="/review" element={<ReviewPage />} />
                <Route path="/habits" element={<HabitsPage />} />
                <Route path="/habits/new" element={<HabitNewPage />} />
                <Route path="/habits/:id" element={<HabitDetailPage />} />
                <Route path="/habits/:id/edit" element={<HabitEditPage />} />
                <Route path="/weekly" element={<WeeklyCheckPage />} />
                <Route path="/settings" element={<SettingsPage />} />
                <Route path="/onboarding" element={<OnboardingPage />} />
              </>
            )}
          </Routes>
          {!needsOnboarding && <NavUnlessLesson />}
        </div>
      </BrowserRouter>
      </RecordedProvider>
    </BridgeProvider>
  );
}
