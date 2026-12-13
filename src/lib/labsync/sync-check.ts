/**
 * labs.sync-check/1 — сверка копий канона LABS (roadmap И-4, идея LABS-010).
 *
 * Канон хранится одновременно в Drive `arena.ai/LABS` и в копиях репозиториев
 * (docs/labs/, у proto-3 — standards/shared/). Ни одна копия не «главнее»:
 * расхождение — задача на слияние. Этот модуль только СРАВНИВАЕТ и классифицирует;
 * запись (—"fix") — отдельный шаг по протоколу SYNC.md (перечитать перед записью).
 *
 * Статусы файла:
 *   match          — локальная копия байт-в-байт равна Drive (MD5)
 *   drift-cosmetic — содержимое отличается только оформлением (паддинг таблиц,
 *                    концы строк, хвостовые пробелы) — нормализованный hash равен
 *   drift          — смысловое расхождение (нужно review и слияние)
 *   missing-local  — файл есть в Drive, в локальной копии нет (сверить и забрать)
 *   local-only     — файла нет в Drive (например, локальный документ проекта):
 *                    не ошибка, но виден в отчёте; заметки обмена `<...>-<дата>.md`
 *                    исключаются из сверки по правилу EXCHANGE.md
 *
 * Exit-коды CLI (как у labs.sync-tool/1 proto-4): 0 — совпадает/косметика,
 * 2 — нужен review, 1 — ошибочный ввод или I/O.
 */
import { createHash } from "node:crypto";

export const SYNC_CHECK_SCHEMA = "labs.sync-check/1";

export type SyncStatus = "match" | "drift-cosmetic" | "drift" | "missing-local" | "local-only";

export interface CanonFileReport {
  file: string;
  status: SyncStatus;
  localMd5: string | null;
  driveMd5: string | null;
  localEdition: string | null;
  driveEdition: string | null;
  /** true, если расхождение сверено по содержимому (снимок скачан), а не только по MD5 */
  contentVerified: boolean;
  note: string | null;
}

export interface NeighborReport {
  repo: string;
  path: string;
  /** найденная папка канона в клоне (docs/labs или standards/shared), null — клона нет */
  canonDir: string | null;
  match: number;
  drift: number;
  missing: number;
  driftedFiles: string[];
}

export interface SyncCheckReport {
  schema: typeof SYNC_CHECK_SCHEMA;
  generatedAt: string;
  localCanonDir: string;
  driveManifest: string | null;
  files: CanonFileReport[];
  neighbors: NeighborReport[];
  driveOnlyNotes: string[];
  summary: { match: number; cosmetic: number; drift: number; missingLocal: number; localOnly: number };
  needsReview: boolean;
}

/** Версия файла: md5 обязателен (источник — манифест Drive или локальный файл), текст опционален. */
export interface FileVersion {
  md5: string | null;
  text?: string | null;
}

/** md5 строки (hex) — совпадает с md5Checksum Drive для того же содержимого. */
export function md5hex(text: string): string {
  return createHash("md5").update(text, "utf8").digest("hex");
}

export function sha256hex(text: string): string {
  return createHash("sha256").update(text, "utf8").digest("hex");
}

/**
 * Нормализация «косметики»: CRLF→LF, хвостовые пробелы строки, паддинг таблиц
 * (наборы из 2+ пробелов/табов схлопываются в один пробел). Смысловым правкам
 * (слова, цифры, пунктуация) нормализация не эквивалентна — это только фильтр шума.
 */
export function normalizeCanonText(text: string): string {
  return text
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map((line) => line.replace(/[ \t]+$/g, "").replace(/[ \t]{2,}/g, " "))
    .join("\n")
    .trim();
}

/** Редакция документа из шапки: «Редакция `labs.sync/1`, 2026-12-03» → «labs.sync/1, 2026-12-03». */
export function extractEdition(text: string | null | undefined): string | null {
  if (!text) return null;
  const head = text.slice(0, 600);
  const m = head.match(/Редакция\s+`([^`]+)`(?:,\s*(\d{4}-\d{2}-\d{2}))?/);
  if (!m) return null;
  return m[2] ? `${m[1]}, ${m[2]}` : m[1];
}

/** Заметки обмена `<проект>-<тема>-<дата>.md` — по EXCHANGE.md в репозитории не обязательны.
 * Признаки: дата YYYY-MM-DD в любом месте имени или префикс проекта (parts-, mat-, labs-).
 * Канонические имена (PROTO4-PRACTICES.md и т.п.) заметками не считаются. */
export function isExchangeNote(name: string): boolean {
  if (/\d{4}-\d{2}-\d{2}/.test(name)) return true;
  return /^(mat[.-]|parts[.-]|labs[.-])/i.test(name);
}

export interface SyncCheckInput {
  localCanonDir: string;
  /** локальные .md канона: имя → {md5, text} */
  local: Record<string, FileVersion>;
  /** манифест Drive: имя → md5Checksum */
  drive: Record<string, string>;
  /** скачанное содержимое Drive-файлов (снимок): имя → текст; уточняет cosmetic/drift */
  snapshots?: Record<string, string>;
  neighbors?: { repo: string; path: string; canonDir: string | null; files: Record<string, string> }[];
  driveManifestPath?: string | null;
  now?: string;
}

export function buildSyncCheckReport(input: SyncCheckInput): SyncCheckReport {
  const { localCanonDir, local, drive } = input;
  const snapshots = input.snapshots ?? {};
  const names = [...new Set([...Object.keys(local), ...Object.keys(drive)])].sort();

  const files: CanonFileReport[] = names.map((name) => {
    const localV = local[name];
    const driveMd5 = drive[name] ?? null;
    if (!localV) {
      // в Drive есть, локально нет — всегда заметка обмена или недостающий канон
      return {
        file: name,
        status: "missing-local",
        localMd5: null,
        driveMd5,
        localEdition: null,
        driveEdition: null,
        contentVerified: false,
        note: null,
      };
    }
    const localMd5 = localV.md5 ?? null;
    if (!driveMd5) {
      return {
        file: name,
        status: "local-only",
        localMd5,
        driveMd5: null,
        localEdition: extractEdition(localV.text),
        driveEdition: null,
        contentVerified: false,
        note: null,
      };
    }
    if (localMd5 === driveMd5) {
      return {
        file: name,
        status: "match",
        localMd5,
        driveMd5,
        localEdition: extractEdition(localV.text),
        driveEdition: extractEdition(localV.text),
        contentVerified: true,
        note: null,
      };
    }
    const snap = snapshots[name];
    if (typeof snap === "string") {
      const cosmetic = normalizeCanonText(localV.text ?? "") === normalizeCanonText(snap);
      return {
        file: name,
        status: cosmetic ? "drift-cosmetic" : "drift",
        localMd5,
        driveMd5,
        localEdition: extractEdition(localV.text),
        driveEdition: extractEdition(snap),
        contentVerified: true,
        note: cosmetic ? "различие только в оформлении (паддинг/концы строк)" : null,
      };
    }
    return {
      file: name,
      status: "drift",
      localMd5,
      driveMd5,
      localEdition: extractEdition(localV.text),
      driveEdition: null,
      contentVerified: false,
      note: "снимок Drive не скачан — скачайте файл и перезапустите, чтобы классифицировать",
    };
  });

  const neighbors: NeighborReport[] = (input.neighbors ?? []).map((n) => {
    const rep: NeighborReport = {
      repo: n.repo,
      path: n.path,
      canonDir: n.canonDir,
      match: 0,
      drift: 0,
      missing: 0,
      driftedFiles: [],
    };
    if (!n.canonDir) return rep;
    for (const name of Object.keys(drive)) {
      const nm = n.files[name];
      if (nm === undefined) {
        rep.missing += 1;
        continue;
      }
      if (nm === drive[name]) rep.match += 1;
      else {
        rep.drift += 1;
        rep.driftedFiles.push(name);
      }
    }
    rep.driftedFiles.sort();
    return rep;
  });

  const summary = {
    match: files.filter((f) => f.status === "match").length,
    cosmetic: files.filter((f) => f.status === "drift-cosmetic").length,
    drift: files.filter((f) => f.status === "drift").length,
    missingLocal: files.filter((f) => f.status === "missing-local").length,
    localOnly: files.filter((f) => f.status === "local-only").length,
  };

  return {
    schema: SYNC_CHECK_SCHEMA,
    generatedAt: input.now ?? new Date().toISOString(),
    localCanonDir,
    driveManifest: input.driveManifestPath ?? null,
    files,
    neighbors,
    driveOnlyNotes: names.filter((n) => !local[n] && isExchangeNote(n)),
    summary,
    needsReview: summary.drift > 0 || countCanonMissing(files) > 0,
  };
}

// missing-local делится на заметки обмена (норма, EXCHANGE.md) и недостающий канон (review).
function countCanonMissing(files: CanonFileReport[]): number {
  return files.filter((f) => f.status === "missing-local" && !isExchangeNote(f.file)).length;
}
