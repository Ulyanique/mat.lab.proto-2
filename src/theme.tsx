import { useEffect } from "react";
import { create } from "zustand";
import { useLanguage } from "@/i18n";

export type ThemePreference = "auto" | "dark" | "light";
export type ResolvedTheme = "dark" | "light";

/** Shared ecosystem storage key per DECISIONS D-5 ("dark" | "light", omitted for "auto"). */
export const THEME_KEY = "lab.theme";

export function nextThemePreference(current: ThemePreference): ThemePreference {
  if (current === "auto") return "dark";
  if (current === "dark") return "light";
  return "auto";
}

export function resolveTheme(preference: ThemePreference, systemPrefersLight: boolean): ResolvedTheme {
  if (preference === "dark" || preference === "light") return preference;
  return systemPrefersLight ? "light" : "dark";
}

export function readStoredPreference(
  storage: Pick<Storage, "getItem"> | undefined = globalThis.localStorage,
): ThemePreference {
  try {
    const raw = storage?.getItem(THEME_KEY);
    return raw === "dark" || raw === "light" ? raw : "auto";
  } catch {
    return "auto";
  }
}

export function writeStoredPreference(
  preference: ThemePreference,
  storage: Pick<Storage, "setItem" | "removeItem"> | undefined = globalThis.localStorage,
): void {
  try {
    if (preference === "auto") storage?.removeItem(THEME_KEY);
    else storage?.setItem(THEME_KEY, preference);
  } catch {
    /* storage may be unavailable */
  }
}

export function readSystemPrefersLight(): boolean {
  try {
    return Boolean(typeof window !== "undefined" && window.matchMedia?.("(prefers-color-scheme: light)").matches);
  } catch {
    return false;
  }
}

export function applyDocumentTheme(theme: ResolvedTheme): void {
  if (typeof document !== "undefined" && document.documentElement) {
    document.documentElement.dataset.theme = theme;
  }
}

interface ThemeState {
  preference: ThemePreference;
  resolved: ResolvedTheme;
  setPreference: (preference: ThemePreference) => void;
  cycle: () => void;
  syncFromSystem: () => void;
}

const initialPref = readStoredPreference();
const initialResolved = resolveTheme(initialPref, readSystemPrefersLight());
applyDocumentTheme(initialResolved);

export const useTheme = create<ThemeState>((set, get) => ({
  preference: initialPref,
  resolved: initialResolved,
  setPreference: (preference) => {
    writeStoredPreference(preference);
    const resolved = resolveTheme(preference, readSystemPrefersLight());
    applyDocumentTheme(resolved);
    set({ preference, resolved });
  },
  cycle: () => {
    get().setPreference(nextThemePreference(get().preference));
  },
  syncFromSystem: () => {
    const preference = readStoredPreference();
    const resolved = resolveTheme(preference, readSystemPrefersLight());
    applyDocumentTheme(resolved);
    set({ preference, resolved });
  },
}));

/** Cyclic theme toggle ("auto -> dark -> light") per DECISIONS D-5. */
export function ThemeControl() {
  const language = useLanguage((s) => s.language);
  const preference = useTheme((s) => s.preference);
  const resolved = useTheme((s) => s.resolved);
  const cycle = useTheme((s) => s.cycle);
  const syncFromSystem = useTheme((s) => s.syncFromSystem);

  useEffect(() => {
    syncFromSystem();
    let mq: MediaQueryList | null = null;
    try {
      mq = window.matchMedia?.("(prefers-color-scheme: light)") ?? null;
    } catch {
      mq = null;
    }
    const onChange = () => syncFromSystem();
    mq?.addEventListener?.("change", onChange);
    window.addEventListener("storage", onChange);
    return () => {
      mq?.removeEventListener?.("change", onChange);
      window.removeEventListener("storage", onChange);
    };
  }, [syncFromSystem]);

  const next = nextThemePreference(preference);
  const shortRu: Record<ThemePreference, string> = {
    auto: "Тема: авто",
    dark: "Тема: тёмная",
    light: "Тема: светлая",
  };
  const shortEn: Record<ThemePreference, string> = {
    auto: "Theme: auto",
    dark: "Theme: dark",
    light: "Theme: light",
  };
  const nextRu: Record<ThemePreference, string> = {
    auto: "авто",
    dark: "тёмную",
    light: "светлую",
  };
  const resolvedRu: Record<ResolvedTheme, string> = {
    dark: "тёмная",
    light: "светлая",
  };

  const label = language === "en" ? shortEn[preference] : shortRu[preference];
  const hint =
    language === "en"
      ? preference === "auto"
        ? `Theme: auto (system ${resolved}) — switch to ${next}`
        : `${shortEn[preference]} — switch to ${next}`
      : preference === "auto"
        ? `Тема: авто (система: ${resolvedRu[resolved]}) — переключить на ${nextRu[next]}`
        : `${shortRu[preference]} — переключить на ${nextRu[next]}`;

  return (
    <button type="button" data-theme-toggle={preference} aria-label={hint} title={hint} onClick={cycle}>
      {label}
    </button>
  );
}
