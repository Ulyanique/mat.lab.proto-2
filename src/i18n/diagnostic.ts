import { translate, type Language } from "./index";

/** Translate known diagnostics at presentation time; unknown engine/browser messages stay intact. */
export function translateDiagnostic(language: Language, message: string): string {
  if (language === "en") {
    const image = /^Карта ([a-zA-Z0-9_-]+): (нужен PNG|размер PNG больше 4096×4096)$/.exec(message);
    if (image)
      return `Map ${image[1]}: ${image[2] === "нужен PNG" ? "PNG required" : "PNG dimensions exceed 4096×4096"}`;
    const unknownMap = /^Неизвестная карта: (.+)$/.exec(message);
    if (unknownMap) return `Unknown map: ${unknownMap[1]}`;
    const badEntry = /^Недопустимый или повторный файл ZIP: (.+)$/.exec(message);
    if (badEntry) return `Invalid or duplicate ZIP entry: ${badEntry[1]}`;
    const badField = /^Некорректное поле ([a-zA-Z0-9_.-]+)$/.exec(message);
    if (badField) return `Invalid field ${badField[1]}`;
    const badMap = /^Некорректная карта ([a-zA-Z0-9_-]+)$/.exec(message);
    if (badMap) return `Invalid map ${badMap[1]}`;
    const undeclared = /^Неописанный файл: (.+)$/.exec(message);
    if (undeclared) return `Undeclared file: ${undeclared[1]}`;
  }
  return translate(language, message);
}
