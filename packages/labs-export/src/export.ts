/**
 * labs-export — общие помощники экспорта файлов экосистемы LABS (стандарт §6).
 * Без зависимостей; копируется в проекты.
 */

/** Скачивание Blob с корректным revokeObjectURL */
export function download(blob: Blob, name: string): void {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}

/** База имени файла экспорта: id объекта → безопасное имя (стандарт: <base>[_map].<ext>) */
export function fileBase(id: string): string {
  return id.replace(/[^\w.]+/g, "_").replace(/^_+|_+$/g, "") || "export";
}

/** Имя карты: fileBase + суффикс карты */
export function mapName(base: string, map: string, ext = "png"): string {
  return `${fileBase(base)}_${map}.${ext}`;
}
