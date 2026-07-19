export type AppTab = "library" | "queue" | "player" | "settings";

export const APP_TABS: { id: AppTab; label: string }[] = [
  { id: "library", label: "ライブラリ" },
  { id: "queue", label: "キュー" },
  { id: "player", label: "再生中" },
  { id: "settings", label: "設定" },
];
