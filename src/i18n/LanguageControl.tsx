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
        <option value="en">EN</option>
      </select>
      <span id="language-scope" className="sr-only">
        Interface, built-in presets and known diagnostics are translated; user text, file names and raw browser/WebGL
        errors stay unchanged. Переведены интерфейс, встроенные пресеты и известные диагностики; пользовательский текст,
        имена файлов и сырые ошибки браузера/WebGL не изменяются.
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
