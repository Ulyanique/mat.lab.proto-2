import { create } from "zustand";
import { english } from "./catalog";

export type Language = "ru" | "en";
export const LANGUAGE_KEY = "procmat.language.v1";

/** Unknown text falls back to its original Russian; user-owned material names are never passed here. */
export function translate(language: Language, text: string): string {
  return language === "en" && Object.prototype.hasOwnProperty.call(english, text) ? english[text] : text;
}

function initialLanguage(): Language {
  try {
    return typeof localStorage !== "undefined" && localStorage.getItem(LANGUAGE_KEY) === "en" ? "en" : "ru";
  } catch {
    return "ru";
  }
}

interface LanguageState {
  language: Language;
  setLanguage: (language: Language) => void;
}
export const useLanguage = create<LanguageState>((set) => ({
  language: initialLanguage(),
  setLanguage: (language) => {
    try {
      localStorage.setItem(LANGUAGE_KEY, language);
    } catch {
      /* storage may be unavailable */
    }
    set({ language });
  },
}));

export function useT() {
  const language = useLanguage((s) => s.language);
  return (text: string) => translate(language, text);
}
