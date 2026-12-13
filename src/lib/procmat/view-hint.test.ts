import { describe, expect, it } from "vitest";
import { mergeViewHint } from "./view-hint";
import type { MaterialGraph } from "./types";

const G = (view?: unknown) => ({ id: "x", view }) as unknown as MaterialGraph;

describe("procmat: подсказка показа (view-hint)", () => {
  const base = { tone: "neutral", background: "env", bloom: false, exposure: 1 };

  it("применяет известные поля", () => {
    const next = mergeViewHint(base, G({ tone: "aces", background: "dark", bloom: true }));
    expect(next).toEqual({ tone: "aces", background: "dark", bloom: true, exposure: 1 });
  });

  it("экспозиция в диапазоне 0.3..3", () => {
    expect(mergeViewHint(base, G({ exposure: 1.4 })).exposure).toBe(1.4);
    expect(mergeViewHint(base, G({ exposure: 9 })).exposure).toBe(1);
    expect(mergeViewHint(base, G({ exposure: -2 })).exposure).toBe(1);
    expect(mergeViewHint(base, G({ exposure: Number.NaN })).exposure).toBe(1);
  });

  it("мусорные tone/background отбрасываются", () => {
    const next = mergeViewHint(base, G({ tone: "cineon", background: "space" }));
    expect(next.tone).toBe("neutral");
    expect(next.background).toBe("env");
  });

  it("без подсказки base не меняется", () => {
    const b = { ...base };
    expect(mergeViewHint(b, G(undefined))).toEqual(b);
    expect(mergeViewHint(b, G(null))).toEqual(b);
    expect(mergeViewHint(b, null)).toEqual(b);
  });
});
