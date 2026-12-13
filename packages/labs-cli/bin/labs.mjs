#!/usr/bin/env node
/**
 * labs — бинарь labs-cli (roadmap И-3). Тонкая обёртка: вся логика в
 * src/cli.js с внедряемым окружением. Запуск без сборки: node bin/labs.mjs.
 */
import { main } from "../src/cli.js";

process.exitCode = await main(process.argv.slice(2), { cwd: process.cwd() });
