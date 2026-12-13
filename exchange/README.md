# exchange/ — обменные фикстуры LABS

Фикстуры для конвертеров между лабораториями (см. `docs/labs.md`, И-7/И-9).

- `matgen/*.json` — 64 материала **mat.lab.proto-1** (исходный формат matgen) — вход для
  `npx tsx scripts/convert-matgen.mjs` (выход по умолчанию `out-matgen/`, в git не попадает).
- `parts/materials.json` — каталог из 20 покрытий **parts.lab.proto-2** — вход для
  `npx tsx scripts/convert-parts.mjs` (выход `out-parts/`).

Корректность конвертации охраняется тестами (`convert.test.ts`, `convert-parts.test.ts`):
каждый источник обязан превращаться в граф, проходящий `validateGraph` + `compileGraph`.

Каталоги прото не копируются сюда автоматически — обновлять при изменениях в родственных
репозиториях (см. `docs/proto-1-exchange.md`, `docs/parts-lab-exchange.md`).

- `matrix-*.md` — снапшот матрицы соответствия `labs.matrix/1` (labs-cli, И-3):
  локальные факты клонов на дату запуска; метки клонов — из конфига
  (`labs.config.local.json` песочницы указывает снимки в `/tmp`).

Крупные результаты обмена (отчёты о потерях, сверки) фиксируются в каноническом LABS-пакете:
Drive `arena.ai/LABS` (папка обмена экосистемы) и копия `docs/labs/` — реестры PRACTICES,
EXCHANGE, REPOSITORIES-USED.
