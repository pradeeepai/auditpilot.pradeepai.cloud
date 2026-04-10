import { useState, useEffect, useCallback } from "react";
import { Moon, Palette, Sun } from "lucide-react";

const themes = [
  { key: "", label: "Light", preview: "#fffdfc", accent: "#ff5101" },
  { key: "berlin", label: "Berlin", preview: "#f9f8f5", accent: "#2b5f44" },
  { key: "default-dark", label: "Dark", preview: "#121110", accent: "#ff6b2c" },
  { key: "berlin-dark", label: "Berlin Dark", preview: "#111312", accent: "#3d8b63" },
  { key: "dark-blue", label: "Navy", preview: "#0f1117", accent: "#4f89f5" },
  { key: "dark-green", label: "Terminal", preview: "#0d1210", accent: "#12a66a" },
  { key: "dark-amber", label: "Amber", preview: "#131008", accent: "#f59e0b" },
  { key: "midnight", label: "Midnight", preview: "#111111", accent: "#9a9a9a" },
];

// Persist theme in URL hash param (?theme=xxx) since localStorage is blocked in iframes
function getThemeFromUrl(): string {
  try {
    const hash = window.location.hash;
    const qIdx = hash.indexOf("?");
    if (qIdx === -1) return "";
    const params = new URLSearchParams(hash.slice(qIdx));
    return params.get("theme") ?? "";
  } catch {
    return "";
  }
}

function setThemeInUrl(key: string) {
  try {
    const hash = window.location.hash;
    const qIdx = hash.indexOf("?");
    const basePath = qIdx === -1 ? hash : hash.slice(0, qIdx);
    const params = qIdx === -1 ? new URLSearchParams() : new URLSearchParams(hash.slice(qIdx));
    if (key) {
      params.set("theme", key);
    } else {
      params.delete("theme");
    }
    const qs = params.toString();
    window.location.hash = qs ? `${basePath}?${qs}` : basePath;
  } catch {
    /* ignore */
  }
}

export function useTheme() {
  const [current, setCurrent] = useState(() => getThemeFromUrl());

  // Apply theme on mount and when URL changes
  useEffect(() => {
    const theme = getThemeFromUrl();
    if (theme) {
      document.documentElement.setAttribute("data-theme", theme);
    } else {
      document.documentElement.removeAttribute("data-theme");
    }
    setCurrent(theme);
  }, []);

  const setTheme = useCallback((key: string) => {
    if (key) {
      document.documentElement.setAttribute("data-theme", key);
    } else {
      document.documentElement.removeAttribute("data-theme");
    }
    setCurrent(key);
    setThemeInUrl(key);
  }, []);

  return { current, setTheme, themes };
}

export default function ThemeSwitcher() {
  const [open, setOpen] = useState(false);
  const { current, setTheme } = useTheme();
  const isDark = current.includes("dark") || current === "midnight";

  return (
    <div className="relative flex items-center gap-1">
      <button
        onClick={() => setTheme(isDark ? "" : "default-dark")}
        className="flex items-center gap-1.5 px-2 py-1.5 rounded-md text-[11px] transition-colors"
        style={{ color: "var(--color-text-muted)" }}
        data-testid="btn-theme-dark-toggle"
      >
        {isDark ? <Sun size={12} /> : <Moon size={12} />}
        <span className="mono">Dark</span>
      </button>
      <button
        onClick={() => setOpen(o => !o)}
        className="flex items-center gap-1.5 px-2 py-1.5 rounded-md text-[11px] transition-colors hover:bg-ds-bg-card-hover"
        style={{ color: "var(--color-text-muted)" }}
        data-testid="btn-theme-switcher"
      >
        <Palette size={12} />
        <span className="mono">Theme</span>
      </button>

      {open && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setOpen(false)} />
          <div
            className="absolute bottom-full left-0 mb-2 z-50 p-2 rounded-xl border animate-fade-in min-w-[180px]"
            style={{
              background: "var(--color-bg-card)",
              borderColor: "var(--color-border-subtle)",
              boxShadow: "0 8px 30px rgba(0,0,0,0.12)",
            }}
          >
            <div className="panel-label px-2 py-1 mb-1">Theme</div>
            {themes.map(t => (
              <button
                key={t.key}
                onClick={() => { setTheme(t.key); setOpen(false); }}
                className="w-full flex items-center gap-2.5 px-2 py-1.5 rounded-md text-left text-xs transition-colors"
                style={{
                  color: current === t.key ? "var(--color-accent)" : "var(--color-text-secondary)",
                  background: current === t.key ? "var(--color-bg-active)" : "transparent",
                }}
                data-testid={`theme-${t.key || "default"}`}
              >
                <div className="flex items-center gap-1">
                  <div
                    className="w-3.5 h-3.5 rounded-full border"
                    style={{ background: t.preview, borderColor: t.accent }}
                  />
                  <div
                    className="w-2 h-2 rounded-full -ml-2"
                    style={{ background: t.accent }}
                  />
                </div>
                <span>{t.label}</span>
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
