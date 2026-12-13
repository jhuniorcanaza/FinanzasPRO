"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from "react";
import { Moon, Sun } from "lucide-react";

export type FinlyTheme = "light" | "dark";

interface ThemeContextValue {
  theme: FinlyTheme;
  setTheme: (theme: FinlyTheme) => void;
  toggleTheme: () => void;
}

const ThemeContext = createContext<ThemeContextValue>({
  theme: "light",
  setTheme: () => {},
  toggleTheme: () => {},
});

const STORAGE_KEY = "finly_theme";

function applyThemeToDom(theme: FinlyTheme) {
  if (typeof document === "undefined") return;
  document.documentElement.dataset.theme = theme;
  document.documentElement.style.colorScheme = theme;
  const metaTheme = document.querySelector('meta[name="theme-color"]');
  if (metaTheme) {
    metaTheme.setAttribute("content", theme === "light" ? "#f6f8fb" : "#0b0f17");
  }
}

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [theme, setThemeState] = useState<FinlyTheme>("light");

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(STORAGE_KEY);
      const initial: FinlyTheme = saved === "dark" ? "dark" : "light";
      setThemeState(initial);
      applyThemeToDom(initial);
    } catch {
      applyThemeToDom("light");
    }

    // Prevent mouse wheel from accidentally incrementing/decrementing focused number inputs
    const handleWheel = (e: WheelEvent) => {
      const active = document.activeElement;
      if (
        active instanceof HTMLInputElement &&
        active.type === "number" &&
        e.target === active
      ) {
        active.blur();
      }
    };
    window.addEventListener("wheel", handleWheel, { passive: true });
    return () => window.removeEventListener("wheel", handleWheel);
  }, []);

  const setTheme = useCallback((next: FinlyTheme) => {
    setThemeState(next);
    applyThemeToDom(next);
    try {
      window.localStorage.setItem(STORAGE_KEY, next);
    } catch {}
  }, []);

  const toggleTheme = useCallback(() => {
    setThemeState((prev) => {
      const next: FinlyTheme = prev === "light" ? "dark" : "light";
      applyThemeToDom(next);
      try {
        window.localStorage.setItem(STORAGE_KEY, next);
      } catch {}
      return next;
    });
  }, []);

  return (
    <ThemeContext.Provider value={{ theme, setTheme, toggleTheme }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  return useContext(ThemeContext);
}

export function ThemeToggleButton({
  compact = false,
  className = "",
}: {
  compact?: boolean;
  className?: string;
}) {
  const { theme, toggleTheme } = useTheme();
  const isLight = theme === "light";

  return (
    <button
      type="button"
      onClick={toggleTheme}
      className={`inline-flex items-center gap-1.5 rounded-xl border border-slate-800 bg-slate-900 px-2.5 py-1.5 text-xs font-medium text-slate-300 transition hover:border-emerald-500/50 hover:text-white ${className}`}
      title={isLight ? "Cambiar a modo oscuro" : "Cambiar a modo claro"}
      aria-label={isLight ? "Cambiar a modo oscuro" : "Cambiar a modo claro"}
    >
      {isLight ? (
        <Moon className="h-3.5 w-3.5 text-slate-500" />
      ) : (
        <Sun className="h-3.5 w-3.5 text-amber-400" />
      )}
      {!compact && (
        <span className="hidden sm:inline">
          {isLight ? "Oscuro" : "Claro"}
        </span>
      )}
    </button>
  );
}
