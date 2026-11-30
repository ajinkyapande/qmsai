"use client";
import { useEffect, useState } from "react";

type Theme = "system" | "light" | "dark";
const NEXT: Record<Theme, Theme> = { system: "light", light: "dark", dark: "system" };
const LABEL: Record<Theme, string> = { system: "◐ Auto", light: "☀ Light", dark: "☾ Dark" };

/** Cycles Auto (follows the OS) -> Light -> Dark; remembered in this browser only. */
export function ThemeToggle() {
  const [theme, setTheme] = useState<Theme>("system");
  useEffect(() => {
    try {
      const saved = localStorage.getItem("qms-theme");
      if (saved === "light" || saved === "dark") setTheme(saved);
    } catch {
      /* storage blocked: stay on Auto */
    }
  }, []);
  function cycle() {
    const next = NEXT[theme];
    setTheme(next);
    try {
      if (next === "system") localStorage.removeItem("qms-theme");
      else localStorage.setItem("qms-theme", next);
    } catch {
      /* ignore */
    }
    if (next === "system") delete document.documentElement.dataset.theme;
    else document.documentElement.dataset.theme = next;
  }
  return (
    <button type="button" className="ghost" onClick={cycle} aria-label={`Theme: ${theme}. Click to change.`}>
      {LABEL[theme]}
    </button>
  );
}
