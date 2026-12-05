"use client";

import React, { createContext, useContext, useEffect, useState } from "react";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

interface AppPreferencesContextValue {
  theme: "light" | "dark";
  toggleTheme: () => void;
  setTheme: (t: "light" | "dark") => void;
  canInstallPwa: boolean;
  triggerInstallPwa: () => Promise<void>;
}

const AppPreferencesContext = createContext<AppPreferencesContextValue>({
  theme: "light",
  toggleTheme: () => {},
  setTheme: () => {},
  canInstallPwa: false,
  triggerInstallPwa: async () => {},
});

export function useAppPreferences() {
  return useContext(AppPreferencesContext);
}

export function PwaAndThemeProvider({ children }: { children: React.ReactNode }) {
  const [theme, setThemeState] = useState<"light" | "dark">("light");
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);

  useEffect(() => {
    const saved = localStorage.getItem("culinaledger_theme") as "light" | "dark" | null;
    const initial =
      saved ||
      (window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");
    setThemeState(initial);
    document.documentElement.classList.toggle("dark", initial === "dark");

    // Registrasi Service Worker PWA
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => {
        // SW gagal pada mode non-HTTPS tertentu dapat diabaikan dengan aman
      });
    }

    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };

    window.addEventListener("beforeinstallprompt", onBeforeInstall);
    return () => window.removeEventListener("beforeinstallprompt", onBeforeInstall);
  }, []);

  const setTheme = (next: "light" | "dark") => {
    setThemeState(next);
    localStorage.setItem("culinaledger_theme", next);
    document.documentElement.classList.toggle("dark", next === "dark");
  };

  const toggleTheme = () => {
    setTheme(theme === "light" ? "dark" : "light");
  };

  const triggerInstallPwa = async () => {
    if (!deferredPrompt) return;
    await deferredPrompt.prompt();
    await deferredPrompt.userChoice;
    setDeferredPrompt(null);
  };

  return (
    <AppPreferencesContext.Provider
      value={{
        theme,
        toggleTheme,
        setTheme,
        canInstallPwa: Boolean(deferredPrompt),
        triggerInstallPwa,
      }}
    >
      {children}
    </AppPreferencesContext.Provider>
  );
}
