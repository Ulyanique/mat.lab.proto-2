#!/usr/bin/env node
import { readFileSync, statSync } from "node:fs";
import { inspectPartsdef } from "../packages/partsdef/partsdef.ts";

const file = process.argv[2];
if (!file || process.argv.length !== 3) {
  console.error("Использование: npm run partsdef:check -- <файл.json>");
  process.exitCode = 1;
} else {
  try {
    if (statSync(file).size > 5_000_000) throw new Error("Файл больше 5 МБ");
    const text = new TextDecoder("utf-8", { fatal: true }).decode(readFileSync(file));
    const parsed = JSON.parse(text);
    const errors = inspectPartsdef(parsed);
    if (errors.length) {
      for (const error of errors) console.error(`- ${error}`);
      process.exitCode = 1;
    } else
      console.log("Структура и ссылки проверены; выражения, геометрия и нормативная достоверность не проверялись.");
  } catch (error) {
    console.error(`Ошибка чтения: ${error.message}`);
    process.exitCode = 1;
  }
}
