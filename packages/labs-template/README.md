# labs-template

Шаблон новой лаборатории экосистемы **LABS** (И-2). Собирается за минуты: копировать папку
в новый репозиторий `https://github.com/Ulyanique/<domain>.lab.proto-1`, заменить `LABS · TEMPLATE`
на имя лаборатории, залить домен в слои.

## Что внутри

| Файл                                              | Назначение                                                                                                   |
| ------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| `package.json`                                    | стек LABS (React 19, Vite 7, Tailwind 4, TS strict, Vitest, ESLint, Prettier, sparticuz+puppeteer) и команды |
| `vite.config.ts`                                  | single-file сборка + `allowedHosts` (превью-окружения)                                                       |
| `tsconfig.json`                                   | strict TS                                                                                                    |
| `src/index.css`                                   | токены LABS (`labs-ui-tokens`)                                                                               |
| `src/main.tsx`                                    | шрифты + StrictMode                                                                                          |
| `src/App.tsx`                                     | каркас: шапка / каталог 264px / центр / инспектор 324px, `data-library-item`                                 |
| `src/ui/ErrorBoundary.tsx`                        | граница ошибок                                                                                               |
| `src/rng.ts`                                      | общий ГПСЧ (`labs-rng`)                                                                                      |
| `.github/workflows-updates/ci.yml`                | CI (typecheck → lint → test → build; переносится в `.github/workflows/` вручную)                             |
| `scripts/visual-check.mjs`                        | визуальный smoke (`labs-visual`)                                                                             |
| `.prettierrc.json`, `.editorconfig`, `.gitignore` | стандарты                                                                                                    |

## Вход в экосистему (чек-лист, labs.md §4)

1. Заменить `name`/`description` в package.json, `LABS · TEMPLATE` в App.tsx, title в index.html.
2. Скопировать `docs/lab-standards.md` и `docs/labs.md` (текущая версия!) из эталонного репозитория (mat.lab.proto-2).
3. Создать `AGENTS.md` по образцу mat.lab.proto-2 (§7: команды, грабли, версия принятого стандарта).
4. Выбрать акцент `--color-acc` (не оранжевый — он у mat.lab).
5. Написать домен в слои `src/<core>/`, `src/<render>/`; каталог — JSON через `import.meta.glob`.
6. Прогнать `npm ci && npm run typecheck && npm run lint && npm test && npm run build`.
7. Заполнить строку матрицы соответствия в `docs/lab-standards.md` §10 (PR в эталон).
