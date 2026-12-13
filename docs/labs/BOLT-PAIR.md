# LABS — один болт, две явные native-ссылки

Редакция `labs.bolt-pair/1`, 2026-12-03. Локальный статус **partial**: один preset,
не универсальный переводчик каталогов и не независимое принятие соседом.

## Пользовательский сценарий

Открыть ISO 4017 → «Параметры» → **LABS · Один болт в proto-3 и proto-4**.
Для M10×40, std=ISO, hand=1, main=zinc_clear показаны две native-проекции:

- proto-3: `#iso4017?size=M10&l=40&grade=8.8&finish=zinc`
- proto-4: `#iso4017?std=ISO&size=M10&l=40&hand=1&m_main=zinc_clear`

Hash нужно подставить в адрес **соответствующего приложения**. Это не публичный
хостинг proto-3: feature не угадывает deployed URL и не перенаправляет на GitHub.
Обычная кнопка «Ссылка» proto-4 по-прежнему пишет query, без общей миграции writer.

Для обратного переноса вставить явную proto-3 ссылку/hash, нажать «Проверить»,
прочитать результат и подтвердить замену. Проверка не меняет деталь. После согласия
одновременно заменяются параметры и основной материал; геометрия/масса заново
считаются местным движком, Stage не remount. Принятый preset переживает URL reload.

Неподдержанные size/length/grade/finish, дубли/лишние поля, query+hash, unsafe keys,
слишком длинный текст отклоняются. Изменение текста снимает проверку и согласие.
Полный HTTP(S) URL используется только для извлечения hash — запросов к нему нет;
credentials и query запрещены. JSON-правки и внешний appearance блокируют перенос,
а не теряются незаметно. Экспорт текущей иной конфигурации не выдаёт preset за неё.

## Почему сопоставление не «по похожему имени»

В `standards/conformance/bolt-pair-v1/profile.json` закреплены:

| Поле | Proto-4 | Proto-3 |
|---|---|---|
| Деталь | iso4017 | iso4017, наследуется от iso4014 |
| Размер / длина | size=M10, l=40 | size=M10, l=40 |
| Вариант | std=ISO, hand=1 | ISO 4017; grade=8.8 — явная настройка, не сертификат |
| Материал | slot main=zinc_clear | parameter finish=zinc |
| Плотность | 7850 кг/м³ | 7850 кг/м³ |
| Проверенные размеры, мм | d=10, P=1.5, l=40, s=16, k=6.4 | Те же значения |

Совпали выбранные catalog PBR-поля: color, metalness, roughness, clearcoat,
clearcoatRoughness, micro, cover. При drift этих полей/плотности/размеров feature
отказывает и требует новой сверки. Name/family и остальные поля не объявлены равными.
Никакого global alias `zinc → zinc_clear`, тем более `a2 → stainless_a2`, не добавлено.
Обычный reader из [URL-STATE](URL-STATE.md) не выполняет эту предметную адаптацию.

**Не проверены и не обещаны:** равенство mesh, объёма, массы, всех радиусов/размеров,
shader pixels, физическая калибровка покрытия, марка стали или прочность 8.8,
соответствие нормативному изданию, полноценный импорт определения детали.
Правая резьба ограничивает местный пример; отдельный left-hand transfer не реализован.

## Фактическое CPU evidence

Новый source snapshot proto-3: **fe773e61708950be7c36cb20eb14a913b40f5b29**,
https://github.com/Ulyanique/parts.lab.proto-3/tree/fe773e61708950be7c36cb20eb14a913b40f5b29

Исполнены оригинальные `readLink`, `buildHash`, `resolveExtends`, `resolveParams`,
`buildScope`; peer source/aliases не патчились. Harness собирает только необходимые
две исходные детали с настоящими inheritance/table/materials, без Vite import.meta.glob.
Оригинальный public engine entry point импортируется с исходным peer tsconfig.
До import проверяются source hashes и версии jsep 1.6.0, Three 0.187.0, Manifold 3.5.5.
На первом CPU шаге геометрия proto-3 и его UI/test suite не запускались;
последующая browser-проверка ниже отдельно проверяет одну production-конфигурацию,
но не полный набор тестов соседа.

`observed-proto3.json` содержит фактические параметры, размеры, плотность, native
writer round-trip и hashes локальных входов. Peer writer сокращает пример до
`#iso4017?size=M10&l=40`, потому что finish/grade равны defaults. Он успешно читает
его обратно **на этом snapshot**, но dedicated inspector намеренно требует явные
finish/grade: defaults без версии не годятся для предметной гарантии переноса.

Это две реализации, проверенные **в одном sandbox**, не независимый peer adoption.
Предыдущие material/URL отчёты остаются историческими на своих SHA; новый snapshot
не заменяет их автоматически и не означает принятие всего обновлённого стандарта.

## Воспроизведение

```bash
npm run standards:bolt-pair  # local only; peer.executed=false, no network
npx vitest run src/interop/__tests__/boltPair.test.ts
npm run verify
npm run test:browser
```

Явный CPU replay reviewed peer (сначала прочитать исходники и MIT):

```bash
mkdir -p out/labs-bolt/proto3
curl -L --fail https://codeload.github.com/Ulyanique/parts.lab.proto-3/tar.gz/fe773e61708950be7c36cb20eb14a913b40f5b29 -o out/labs-bolt/proto3.tar.gz
tar -xzf out/labs-bolt/proto3.tar.gz --strip-components=1 -C out/labs-bolt/proto3
npm install --prefix out/labs-bolt --no-save --no-package-lock --ignore-scripts jsep@1.6.0
npm run standards:bolt-pair -- --peer-dir out/labs-bolt/proto3
```

Root dependencies устанавливаются обычным npm ci. Source hashes/MIT — в kit рядом
с profile/report. Обычный verify не исполняет foreign source и не скачивает его.
Unit gate проверяет сохранённое evidence, а не подменяет собой новый peer replay.
Production browser scenario `scripts/browser/bolt-pair.mjs` проверяет UI inspection,
consent, apply, material density, Stage identity, hash copy, atomic invalid-grade refusal
и reload вместе с остальными browser checks. Общая установка Sparticuz —
[PROTO4-PRACTICES](PROTO4-PRACTICES.md).

## Следующий шаг

Независимый прогон того же profile у proto-3, затем расширение на **одну** другую
конфигурацию с конкретными source evidence. Не масштабировать список aliases
до проверки каталогов и не называть согласованные пять размеров полной CAD parity.
Вклад LABS-002/014 — пользовательский путь поверх существующих contracts, не новый
конкурирующий URL-стандарт; UI tokens и полная синхронизация Drive остаются отдельно.

## Два настоящих production-приложения · 2026-12-03

Следующий шаг выполнен на том же pinned `fe773e6`: исходная production-сборка
proto-3 и production proto-4 открыты в одном Chromium. Использованы реальные UI
copy, Worker build, поля формы и native Share; source/aliases/config соседа не
патчились. Полный source inventory для browser build — `browser-source.json`
(200 файлов src/public/config/index/package/lock/LICENSE); перед build проверяются
hashes, отсутствие добавленных/пропавших source-файлов и symlinks. Исторический
report — `observed-browser.json`, связан с local source/harness hashes.

Фактическая цепочка:
1. Copy hash в proto-4 → открытие proto-3, построение болта, M10/40/8.8/zinc в форме.
2. Пять displayed dimensions совпадают с profile. Из mass/volume Worker report
   обеих реализаций получается плотность 7850 кг/м³ (числовой допуск 1e-6).
3. Реальная кнопка «Ссылка» proto-3 копирует `#iso4017?size=M10&l=40`; после
   reload у него сохраняются grade=8.8/finish=zinc на этом snapshot.
4. Этот сокращённый URL в нашем inspector отклоняется без изменения модели.
   Сообщение теперь объясняет, что grade/finish опущены, и предлагает указать их
   явно — **не** подставляет их молча.
5. Явное восстановление двух полей → повторная проверка → consent → применение
   zinc_clear/M10×40 в proto-4 → успешный local URL reload. Обе страницы без
   uncaught/shader console errors; screenshots просмотрены.

Runtime observations: proto-3 **31.322531 г / 3990.131357 мм³**, proto-4 draft
**30.431407 г / 3876.612306 мм³**. Разница около **0.891125 г**, при одинаковой
плотности. Это разные geometry/tessellation policies (местный draft и исходные
peer defaults), **не** доказательство равной массы или превосходства одной модели.
Причина разницы профилей/геометрии здесь не локализована; полный геометрический
аудит — отдельная задача, не исправлять плотность ради совпадения массы.

```bash
# После скачивания snapshot командой выше; original peer dependencies, без lifecycle scripts:
npm ci --prefix out/labs-bolt/proto3 --ignore-scripts
npm run test:bolt-roundtrip -- --peer-dir out/labs-bolt/proto3
```

Команда явно исполняет reviewed peer `npm run build`, затем локальный build;
без --peer-dir отказывает, сеть/install автоматически не запускает. Chromium и
Playwright — из root npm ci. Все generated builds/logs/screenshots/runtime report —
в ignored `out/labs-bolt/browser-replay/`. Порты выделяются локально и закрываются;
приложения обслуживаются как static production output без dev proxy/модификации
конфига. URL из пользовательского текста не загружается.

`npm run verify` не запускает peer build/browser: он проверяет recorded hashes и
8 source-guard tests (mutation/inventory/build script/symlink cases) offline.
Report не является подписью/сертификатом; при source drift нужен новый реальный
replay, а не ручное обновление hashes. Проверен один desktop-сценарий, не весь peer
UI/visual/a11y suite и не независимый adoption. Следующий полезный шаг — локализовать
разницу геометрии и отдельно получить peer replay, прежде чем расширять presets.

## Понятные границы в UI и явное восстановление · 2026-12-03

Вложенный блок «Что проверено и почему масса отличается» показывает пять размеров,
плотность и **исторические наблюдения**, явно отделённые от текущего расчёта:
proto-3 original defaults 31.323 г, proto-4 draft 30.431 г, fine 30.523 г.
Малый snapshot `src/interop/boltObservations.json` сверяется тестами с настоящими
browser/CPU reports; большие audit reports и source hashes в production UI не входят.
Нормативная точность, прочность, mesh/visual parity и независимый adoption не обещаны.

Для точной сокращённой M10×40 ссылки после отказа доступна кнопка «Подготовить
явный hash (8.8 / zinc)». Она появляется только после проверки bounded safe input
и **выбора пользователем** проверенного примера; не угадывает реальные grade/finish
источника. Действие меняет только текст, снимает проверку/согласие, требует повторной
проверки и отдельного consent. Unsafe/extra/duplicate поля, иной size/length,
частичные grade/finish, query/credentials не получают shortcut. Адрес не загружается.

Повторный two-production-UI replay проверяет историческую таблицу и эту реальную
кнопку вместо ручного восстановления текста. Local browser suite проверяет также
keyboard summary, отсутствие переполнения evidence при 320 px и сброс proposal
после редактирования. Общие tokens/layout не форкались; Stage при чтении не меняется.
Диагностика массы теперь отдельно завершена для выбранных controls:
[BOLT-GEOMETRY](BOLT-GEOMETRY.md), [BOLT-EXPERIMENTS](BOLT-EXPERIMENTS.md),
[BOLT-THREAD](BOLT-THREAD.md). Это объяснение differences, не correction геометрии;
для runtime-решений всё ещё нужен нормативный источник.
