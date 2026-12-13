# labs-visual

Визуальный smoke-тест LABS: headless Chromium (портативный, [@sparticuz/chromium](https://github.com/Sparticuz/chromium) — все системные библиотеки в комплекте), WebGL2 через SwiftShader.

## Использование

1. Скопировать `visual-check.mjs` в `scripts/`.
2. Установить dev-зависимости: `npm i -D @sparticuz/chromium puppeteer-core`.
3. Добавить скрипт: `"visual": "node scripts/visual-check.mjs"`.
4. Под ключевые элементы каталога повесить `data-*`-атрибуты (референс: `data-library-item`).
5. При необходимости отредактировать функцию `probe` под свой домен (mat.lab проверяет `window.__studio`, parts.lab — свою точку монтирования).

## Запуск

```bash
npm run build && npm run visual                                        # соберёт и проверит preview
BASE_URL=http://localhost:5173 npm run visual                          # против запущенного dev-сервера
```

## Что проверяет

- `<canvas>` и живой WebGL2-контекст (SwiftShader);
- отсутствие `console.error` / `pageerror`;
- скриншоты в `screenshots/` (в .gitignore) + клик по элементу каталога;
- код выхода 0/1 — готов к включению в CI.

## Нюансы среды

- Вне AWS Lambda пакет не распаковывает `al2023.tar.br` — скрипт делает это сам
  (`inflate()` + `LD_LIBRARY_PATH`), см. AGENTS.md §4.
- Флаги SwiftShader уже входят в `chromium.args` (graphics mode по умолчанию).
