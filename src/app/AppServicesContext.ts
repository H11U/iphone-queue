import { createContext, useContext } from "react";
import type { AppServices } from "./AppServices";

export const AppServicesContext = createContext<AppServices | null>(null);

export function useAppServices(): AppServices {
  const services = useContext(AppServicesContext);
  if (!services) {
    throw new Error("AppServices are not ready.");
  }
  return services;
}
