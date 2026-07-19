import type { AppTab } from "../app/routes";
import { APP_TABS } from "../app/routes";

export function TabBar({
  activeTab,
  onChange,
}: {
  activeTab: AppTab;
  onChange: (tab: AppTab) => void;
}) {
  return (
    <nav className="tab-bar" aria-label="メイン画面">
      {APP_TABS.map((tab) => (
        <button
          key={tab.id}
          className={tab.id === activeTab ? "tab-bar__item tab-bar__item--active" : "tab-bar__item"}
          type="button"
          onClick={() => onChange(tab.id)}
        >
          {tab.label}
        </button>
      ))}
    </nav>
  );
}
