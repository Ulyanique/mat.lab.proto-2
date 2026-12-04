import { expect, test } from "vitest";
import { mulberry32 } from "./rng";

test("ГПСЧ LABS детерминирован", () => {
  expect(mulberry32(42)()).toBe(mulberry32(42)());
});
