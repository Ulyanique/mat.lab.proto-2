# labs-cli — единые команды и матрица соответствия LABS (И-3)

Реализация roadmap И-3 (`docs/labs.md` §6, идея LABS-016): **единые команды поверх
npm-скриптов** всех лабораторий и **генерация матрицы соответствия по клонам**.
Чистый Node ESM, нулевые зависимости, запуск без сборки. Копируется в проекты как
есть; источник истины — mat.lab.proto-2.

## Команды

| Команда               | Скрипты-кандидаты                       | Назначение                        |
| --------------------- | --------------------------------------- | --------------------------------- |
| `labs verify`         | `verify`                                | typecheck + lint + тесты + сборка |
| `labs dev`            | `dev`, `start`                          | dev-сервер                        |
| `labs build`          | `build`                                 | production-сборка                 |
| `labs test`           | `test`, `test:unit`, `test:run`         | unit-тесты                        |
| `labs visual`         | `visual`, `test:visual`, `visual:check` | визуальный smoke (sparticuz, §8)  |
| `labs export:library` | `export:library`, `export-library`      | снапшот библиотеки материалов     |

Алиасы существуют потому, что диалекты команд в лабораториях различаются (см.
`PRACTICES.md` канона LABS); порядок кандидатов = приоритет.

## Запуск

```bash
npm run labs -- help          # справка
npm run labs -- list          # какие команды доступны в этом репо и через какие скрипты
npm run labs -- run verify    # запустить verify (код выхода = код ребёнка)
npm run labs -- matrix        # матрица по клонам (Markdown в stdout)
npm run labs -- matrix --json # машиночитаемый вывод labs.matrix/1
npm run labs -- matrix --out exchange/matrix.md
npm run labs -- list --repo ../parts.lab.proto-1
```

## Конфигурация клонов

`labs.config.json` в корне репозитория (в git) + `labs.config.local.json`
(переопределение машины, в git не попадает — правило `*.local`):

```json
{
  "clones": [
    "../mat.lab.proto-1",
    "../parts.lab.proto-1",
    "../parts.lab.proto-2",
    "../parts.lab.proto-3",
    "../parts.lab.proto-4"
  ]
}
```

`clones` в local **заменяет** список базы (не смешивается, чтобы не получить смесь
окружений). Текущий репозиторий в список не попадает — он root матрицы.
Отсутствие клонов не ошибка: строка помечается «клон не найден».

## Матрица labs.matrix/1

`labs matrix --json` выдаёт объект со схемой `labs.matrix/1`: факты о root и клонах
(name, HEAD, резолвнутые команды, docs/lab-standards версия, число копий `docs/labs/`,
packages/, exchange/, конвертеры). Это **локальные факты на момент запуска**, а не
сертификат совместимости: по правилам INTEROPERABILITY.md совместимость доказывается
направленными тестами пар версий. Снапшот матрицы коммитится в `exchange/` как
свидетельство (с датой и HEAD root).

Коды выхода: `0` — успех; `1` — ошибочный ввод/IO; `run` возвращает код дочернего
процесса. Обозначение `labs.matrix/2` — при несовместимом изменении схемы.

## Границы

- CLI ничего не пишет в Drive и не синхронизирует документы (это И-4/И-10).
- `run` выполняет npm-скрипты репозитория как есть; за их содержание отвечает проект.
- В Windows npm вызывается как `npm.cmd`; shell не используется.

## Копирование

1. Скопировать каталог `packages/labs-cli/` в свой репозиторий.
2. Добавить в `package.json`: `"labs": "node packages/labs-cli/bin/labs.mjs"`.
3. Создать `labs.config.json` со списком соседей (пути относительно корня).
4. Тесты пакета (`*.test.ts`) подключаются автоматически, если в vitest включён
   `packages/**` (как в эталоне).
