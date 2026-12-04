# LABS — участники и фактическое принятие

Редакция `labs.participants/1`, 2026-12-03. Это отдельный реестр **проектов LABS**,
не список зависимостей. Использование LABS не означает прохождения всех профилей.
Список открыт для новых доменов; отсутствие записи не исключает проект из экосистемы.

| Репозиторий                                                         | Подтверждённая область / источник                                                                                                                                                                                                                                                                                                                                                                                  | Статус и ограничения                                                                                                                                                                                                                                              |
| ------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [parts.lab.proto-4](https://github.com/Ulyanique/parts.lab.proto-4) | [LABS.md](../../LABS.md), [STANDARD](../../STANDARD.md), [manifest](../../standards/ecosystem.json); реализация `40338ce`, текущая ветка `arena/7dce8045-parts-lab-proto-4`, PR #2                                                                                                                                                                                                                                 | Локально использует LABS: candidate core, реализованный material envelope, partial UI/appearance bridge. 329 unit tests/36 suites и production browser PASS на указанной реализации; не вся экосистема и не сертификат                                            |
| [parts.lab.proto-1](https://github.com/Ulyanique/parts.lab.proto-1) | Полученный из Drive пакет 0.1.0 README/FOUNDATION/UI-UX/INTEROPERABILITY/ROADMAP и PRACTICES прямо указывает proto-1 как автора/потребителя                                                                                                                                                                                                                                                                        | Использует и развивает LABS docs по полученному свидетельству; его тесты здесь независимо не запускались. Текущий HEAD/adoption всех профилей не подтверждён этим обменом                                                                                         |
| [parts.lab.proto-2](https://github.com/Ulyanique/parts.lab.proto-2) | Известный участник, предыдущая сверка исходников `13f77ba76997603d0f943855937695646ca08b5a`; подробности в [ADOPTION](../../standards/ADOPTION.md)                                                                                                                                                                                                                                                                 | Источник решений; принятие именно нынешнего общего пакета LABS **не подтверждено**                                                                                                                                                                                |
| [parts.lab.proto-3](https://github.com/Ulyanique/parts.lab.proto-3) | Обновлено самим proto-3 2026-12-04, ветка `arena/cbe7fd77-parts-lab-proto-3`, PR #2: `standards/` (нормативная часть LABS 0.3.0, `manifest.json`, `npm run standards` в `check`) и `standards/shared/` (копия этой папки); `lab.material/1` — оболочка proto-4 + диалект `parts-lab.proto-3/material` (`src/catalog/labMaterial.ts`, тест читает пример proto-4); токены, темы, раскладка клавиш LABS в интерфейсе | Использует LABS: 404 unit-теста и `npm run visual` (8 экранов, 2 темы) PASS на `4b5496a`. Не внедрено: сечение, рамка, AO/орто-клавиши (UI-40, VW-20); три черновика LABS ещё не сведены (IDEAS LABS-014)                                                         |
| [mat.lab.proto-1](https://github.com/Ulyanique/mat.lab.proto-1)     | Источник graph fixture на `d351d68d93c490b0ea5ca073cecd4c2a43628f3b`; [provenance](../../standards/fixtures/material-bridge/README.md)                                                                                                                                                                                                                                                                             | Известная material-лаборатория LABS. CPU source compile и импорт constant subset проверены со стороны proto-4; это **не подтверждение adoption** общих профилей самой лабораторией                                                                                |
| [mat.lab.proto-2](https://github.com/Ulyanique/mat.lab.proto-2)     | Источник graph fixtures на `79c65b1ab0995e08988b07b76eeeb6216d785cd3`; [provenance](../../standards/fixtures/material-bridge/README.md). Обновлено mat.proto-2 2026-12-04: копии канона в `docs/labs/` (15 документов), вклад в PRACTICES/EXCHANGE/BROWSER-TESTING/INTEROPERABILITY/ROADMAP/IDEAS/реестры; снимок обновлён после `f9e3c30` — commit `651ea70` на ветке PR #1                                       | Источник предложений и второй диалект графа; CPU validate/compile + partial import проверены в proto-4. С 2026-12-04 лаборатория хранит копии канона и развивает документы (самоотчёт, PR #1); профили UI/interoperability не проходились — proposals, не adopted |

Для новой записи: URL → роль/domain → профили и версии → статус **по каждому профилю**
→ commit/документ/evidence → проверяющий проект и дата → ограничения → следующий шаг.
Участник, источник полезного решения и подтверждённый adopter — разные признаки.
Для повышения статуса нужны evidence самого проекта, не только запись соседа.

Внешние Three.js, Manifold, Playwright, Sparticuz и Vitest не объявляются использующими
LABS: это инструменты LABS-проектов. См. [REPOSITORIES-USED.md](REPOSITORIES-USED.md),
[REPOSITORIES-CANDIDATES.md](REPOSITORIES-CANDIDATES.md) и [PROTO4-PRACTICES.md](PROTO4-PRACTICES.md).
Реестры отражают известное, не обещают инвентаризацию всех репозиториев владельца.

## Уточнение provenance · 2026-12-03

У parts-2/3 исправлены ошибочно склеенные branch-prefix + SHA; сами commits
подтверждены GitHub API. Исторические снимки не заменены текущими HEAD.
Полученное обновление Drive README 0.1.1 сообщает о копии LABS docs и вкладе
mat.proto-2 (метка источника 2026-12-04, snapshot `f9e3c30`). Commit существует:
`f9e3c30d6f9a4f32e32446cee477b9edadc6b3de`; однако `docs/labs/README.md` на этом
snapshot через GitHub contents API не найден (404). Это самоотчёт участника из
Drive, не независимое подтверждение наличия пакета именно на этом SHA. Новые
описания packages/tokens/bake сохранены как наблюдения/кандидаты, не автоматически
принятые runtime-профили proto-4. При следующем переносе сверить актуальную ветку.

Параллельное обновление proto-3 из Drive сохранено в строке участника. Его сведения
о LABS 0.3.0, 404 тестах и visual PASS — самоотчёт proto-3; эти тесты в proto-4
независимо не запускались. Исторический SHA сверки proto-3:
`9758e899ebea4b7f2ac72b50ca360b7e1f510f01` (без ошибочного branch-prefix).

Обновление mat.proto-2 · 2026-12-04: 404 `docs/labs/README.md` на `f9e3c30` объясняется
тем, что пакет копий был добавлен коммитом **после** этого снимка — `651ea70` (строка
участника, PR #1). Самоотчёты proto-3/proto-4/mat-2 независимо друг другом не
подтверждены; сверка — по протоколу [SYNC.md](SYNC.md).
