import { describe, expect, it } from "vitest";
import {
  THEME_KEY,
  nextThemePreference,
  readStoredPreference,
  resolveTheme,
  writeStoredPreference,
  type ThemePreference,
} from "./theme";

describe("theme contract (DECISIONS D-5)", () => {
  it("cycles strictly in order auto -> dark -> light -> auto", () => {
    expect(nextThemePreference("auto")).toBe("dark");
    expect(nextThemePreference("dark")).toBe("light");
    expect(nextThemePreference("light")).toBe("auto");
  });

  it("resolves explicit theme directly and auto from prefers-color-scheme with dark fallback", () => {
    expect(resolveTheme("dark", true)).toBe("dark");
    expect(resolveTheme("dark", false)).toBe("dark");
    expect(resolveTheme("light", false)).toBe("light");
    expect(resolveTheme("light", true)).toBe("light");
    expect(resolveTheme("auto", false)).toBe("dark");
    expect(resolveTheme("auto", true)).toBe("light");
  });

  it("stores dark/light under lab.theme and deletes the key for auto", () => {
    const map = new Map<string, string>();
    const fakeStorage = {
      getItem: (k: string) => map.get(k) ?? null,
      setItem: (k: string, v: string) => {
        map.set(k, v);
      },
      removeItem: (k: string) => {
        map.delete(k);
      },
    };
    expect(THEME_KEY).toBe("lab.theme");
    expect(readStoredPreference(fakeStorage)).toBe("auto");

    writeStoredPreference("dark", fakeStorage);
    expect(map.get("lab.theme")).toBe("dark");
    expect(readStoredPreference(fakeStorage)).toBe("dark");

    writeStoredPreference("light", fakeStorage);
    expect(map.get("lab.theme")).toBe("light");
    expect(readStoredPreference(fakeStorage)).toBe("light");

    writeStoredPreference("auto", fakeStorage);
    expect(map.has("lab.theme")).toBe(false);
    expect(readStoredPreference(fakeStorage)).toBe("auto");

    map.set("lab.theme", "corrupted");
    expect(readStoredPreference(fakeStorage)).toBe("auto");
  });

  it("survives throwing localStorage without crashing", () => {
    const broken = {
      getItem: (): string | null => {
        throw new Error("SecurityError");
      },
      setItem: () => {
        throw new Error("QuotaExceededError");
      },
      removeItem: () => {
        throw new Error("SecurityError");
      },
    };
    expect(readStoredPreference(broken)).toBe("auto");
    for (const p of ["auto", "dark", "light"] as ThemePreference[]) {
      expect(() => writeStoredPreference(p, broken)).not.toThrow();
    }
  });
});
