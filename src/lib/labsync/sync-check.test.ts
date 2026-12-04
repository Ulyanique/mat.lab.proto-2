import { describe, expect, it } from "vitest";
import {
  buildSyncCheckReport,
  extractEdition,
  isExchangeNote,
  md5hex,
  normalizeCanonText,
  sha256hex,
  SYNC_CHECK_SCHEMA,
} from "./sync-check";

const V = (text: string) => ({ md5: md5hex(text), text });

describe("labsync: хеши", () => {
  it("md5/sha256 — известные значения", () => {
    expect(md5hex("abc")).toBe("900150983cd24fb0d6963f7d28e17f72");
    expect(sha256hex("abc")).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  });
});

describe("labsync: нормализация косметики", () => {
  it("паддинг таблиц, CRLF и хвостовые пробелы схлопываются", () => {
    const a = "| LABS-010 · P1  | Сверка копий  |\r\n| второй  ряд    | x |\r\n";
    const b = "| LABS-010 · P1 | Сверка копий |\n| второй ряд | x |\n";
    expect(normalizeCanonText(a)).toBe(normalizeCanonText(b));
  });
  it("смысловые различия нормализация не скрывает", () => {
    expect(normalizeCanonText("версия 0.1")).not.toBe(normalizeCanonText("версия 0.2"));
  });
});

describe("labsync: редакция и заметки обмена", () => {
  it("extractEdition читает шапку SYNC.md", () => {
    const text = "# LABS — распределённый канон\n\nРедакция `labs.sync/1`, 2026-12-03. Решение…";
    expect(extractEdition(text)).toBe("labs.sync/1, 2026-12-03");
    expect(extractEdition("нет шапки")).toBeNull();
  });
  it("isExchangeNote — дата в имени или префикс проекта; канон не строкой", () => {
    expect(isExchangeNote("proto4-browser-2026-12-03.md")).toBe(true);
    expect(isExchangeNote("2026-12-04-parts-1-4-cross-review.md")).toBe(true);
    expect(isExchangeNote("parts-proto-1-bearing-export-verification.md")).toBe(true);
    expect(isExchangeNote("PROTO4-PRACTICES.md")).toBe(false);
    expect(isExchangeNote("DECISIONS.md")).toBe(false);
    expect(isExchangeNote("IDEAS.md")).toBe(false);
  });
});

describe("labsync: buildSyncCheckReport", () => {
  const CANON = "docs/labs";
  const docA = "# A\n\nРедакция `labs.x/1`, 2026-12-01.\nтело";
  const docAPadded = "# A\n\nРедакция `labs.x/1`, 2026-12-01.  \nтело  \n";
  const docB = "# B\nтело B";
  const docC = "# C\nтело C";
  const docDrift = "# B\nтело B изменено";

  it("совпадение по MD5 → match, contentVerified", () => {
    const r = buildSyncCheckReport({
      localCanonDir: CANON,
      local: { "A.md": V(docA) },
      drive: { "A.md": md5hex(docA) },
    });
    expect(r.files[0]).toMatchObject({ file: "A.md", status: "match", contentVerified: true });
    expect(r.needsReview).toBe(false);
    expect(r.schema).toBe(SYNC_CHECK_SCHEMA);
  });

  it("косметическое расхождение по снимку → drift-cosmetic, exit не красный", () => {
    const r = buildSyncCheckReport({
      localCanonDir: CANON,
      local: { "A.md": V(docAPadded) },
      drive: { "A.md": md5hex(docA) },
      snapshots: { "A.md": docA },
    });
    expect(r.files[0].status).toBe("drift-cosmetic");
    expect(r.summary.cosmetic).toBe(1);
    expect(r.needsReview).toBe(false);
  });

  it("смысловое расхождение → drift и needsReview", () => {
    const r = buildSyncCheckReport({
      localCanonDir: CANON,
      local: { "B.md": V(docDrift) },
      drive: { "B.md": md5hex(docB) },
      snapshots: { "B.md": docB },
    });
    expect(r.files[0].status).toBe("drift");
    expect(r.needsReview).toBe(true);
  });

  it("drift без снимка — не классифицирован, с подсказкой", () => {
    const r = buildSyncCheckReport({
      localCanonDir: CANON,
      local: { "B.md": V(docDrift) },
      drive: { "B.md": md5hex(docB) },
    });
    expect(r.files[0].status).toBe("drift");
    expect(r.files[0].contentVerified).toBe(false);
    expect(r.files[0].note).toContain("снимок");
  });

  it("missing-local канона → needsReview; заметка обмена — нет", () => {
    const r = buildSyncCheckReport({
      localCanonDir: CANON,
      local: {},
      drive: { "C.md": md5hex(docC), "proto4-notes-2026-12-03.md": md5hex("заметка") },
    });
    expect(r.files.map((f) => f.status).sort()).toEqual(["missing-local", "missing-local"]);
    expect(r.driveOnlyNotes).toEqual(["proto4-notes-2026-12-03.md"]);
    expect(r.needsReview).toBe(true);
  });

  it("local-only — виден в отчёте, не ошибка", () => {
    const r = buildSyncCheckReport({
      localCanonDir: CANON,
      local: { "SYNC-TOOL.md": V(docC) },
      drive: {},
    });
    expect(r.files[0].status).toBe("local-only");
    expect(r.needsReview).toBe(false);
  });

  it("соседи: match/drift/missing против Drive; клона нет — canonDir null", () => {
    const r = buildSyncCheckReport({
      localCanonDir: CANON,
      local: { "A.md": V(docA), "B.md": V(docB), "C.md": V(docC) },
      drive: { "A.md": md5hex(docA), "B.md": md5hex(docB), "C.md": md5hex(docC) },
      neighbors: [
        {
          repo: "parts.lab.proto-3",
          path: "../parts.lab.proto-3",
          canonDir: "standards/shared",
          files: { "A.md": md5hex(docA), "B.md": md5hex(docDrift) },
        },
        { repo: "mat.lab.proto-1", path: "../mat.lab.proto-1", canonDir: null, files: {} },
      ],
    });
    expect(r.neighbors[0]).toMatchObject({ repo: "parts.lab.proto-3", match: 1, drift: 1, missing: 1 });
    expect(r.neighbors[0].driftedFiles).toEqual(["B.md"]);
    expect(r.neighbors[1]).toMatchObject({ repo: "mat.lab.proto-1", canonDir: null, match: 0 });
  });
});
