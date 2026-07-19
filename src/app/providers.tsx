import { useEffect, useMemo, useState, type ReactNode } from "react";
import { createAppServices, type AppServices } from "./AppServices";
import { AppServicesContext } from "./AppServicesContext";

export function AppProviders({ children }: { children: ReactNode }) {
  const [services, setServices] = useState<AppServices | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    let currentServices: AppServices | null = null;
    void createAppServices()
      .then((created) => {
        if (cancelled) {
          created.dispose();
          return;
        }
        currentServices = created;
        setServices(created);
      })
      .catch((caught: unknown) => {
        setError(caught instanceof Error ? caught.message : "アプリを初期化できませんでした。");
      });
    return () => {
      cancelled = true;
      currentServices?.dispose();
    };
  }, []);

  const content = useMemo(() => {
    if (error) return <div className="app-loading app-loading--error">{error}</div>;
    if (!services) return <div className="app-loading">Loudness Queueを準備しています</div>;
    return children;
  }, [children, error, services]);

  return <AppServicesContext.Provider value={services}>{content}</AppServicesContext.Provider>;
}
