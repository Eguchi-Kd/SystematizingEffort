import { NavLink } from "react-router";
import Art, { type ArtId } from "../art/Art";

const tabs: { to: string; label: string; icon: ArtId }[] = [
  { to: "/", label: "ホーム", icon: "tab-home" },
  { to: "/review", label: "振り返り", icon: "tab-review" },
  { to: "/habits", label: "習慣", icon: "tab-habits" },
  { to: "/settings", label: "設定", icon: "tab-settings" },
];

/** 下部タブ。今いるタブは枠で囲み、文字の色と太さでも示す(色だけで伝えない) */
export default function BottomNav() {
  return (
    <nav
      className="bottom-actions fixed inset-x-0 bottom-0 z-30 border-t-2 border-border bg-surface pt-1"
      aria-label="メインナビゲーション"
    >
      <ul className="mx-auto flex max-w-lg list-none gap-1 px-2">
        {tabs.map((tab) => (
          <li key={tab.to} className="flex-1">
            <NavLink
              to={tab.to}
              end={tab.to === "/"}
              aria-label={tab.label}
              className={({ isActive }) =>
                `flex min-h-14 flex-col items-center justify-center gap-0.5 rounded-2xl border-2 text-caption no-underline ${
                  isActive
                    ? "border-primary bg-primary-tint font-bold text-primary"
                    : "border-transparent text-text-2"
                }`
              }
            >
              <Art id={tab.icon} size={28} />
              {tab.label}
            </NavLink>
          </li>
        ))}
      </ul>
    </nav>
  );
}
