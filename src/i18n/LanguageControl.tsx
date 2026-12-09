import { useEffect } from "react";
import { useLanguage } from "./index";

/** Shared language preference for all three single-file entry points. */
export function LanguageControl() {
  const language = useLanguage((s) => s.language);
  const setLanguage = useLanguage((s) => s.setLanguage);
  return (
    <>
      <select
        data-language
        aria-label="Language / Язык"
        aria-describedby="language-scope"
        value={language}
        onChange={(event) => setLanguage(event.target.value === "en" ? "en" : "ru")}
      >
        <option value="ru">RU</option>
        <option value="en">EN · partial</option>
      </select>
      <span id="language-scope" className="sr-only">
        English is partial: material names and some diagnostics remain in Russian. Английский перевод пока неполный.
      </span>
    </>
  );
}

export function useDocumentLanguage(ruTitle: string, enTitle: string) {
  const language = useLanguage((s) => s.language);
  useEffect(() => {
    document.documentElement.lang = language;
    document.title = language === "en" ? enTitle : ruTitle;
  }, [language, ruTitle, enTitle]);
}
