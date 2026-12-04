# AGENTS.md

Заметки AI-агентам и разработчикам лаборатории **<DOMAIN>.lab** (шаблон LABS).

## Команды

```bash
npm ci               # установка (обязательно до build/dev)
npm run dev          # dev-сервер (порт 5173)
npm run build        # single-file сборка
npm run typecheck    # tsc --noEmit (strict)
npm run lint         # ESLint
npm test             # Vitest
npm run visual       # визуальный smoke (sparticuz Chromium, SwiftShader)
```

## Архитектура

```
src/<core>/     # ядро домена: без React/DOM, чистая логика, тесты Vitest
src/<render>/   # three.js/сцена/экспорт, dispose()-дисциплина
src/ui/         # React: каркас из шаблона, токены из labs-ui-tokens
src/catalog/    # JSON-каталог через import.meta.glob + index.json
```

## Правила LABS (docs/lab-standards.md)

- Слои не смешиваются; иммутабельные операции над документами; валидация на границе.
- Единицы: мм (геометрия/микрорельеф), UV 0…1 (карты); RNG: mulberry32, seed 0…9999.
- Полный dispose() каждого GPU-ресурса; переживать StrictMode double-mount.
- NaN не покидает приложение; прямые hex-цвета в UI запрещены — только токены.
- CI-эталон: typecheck → lint → test → build; workflow через `.github/workflows-updates/`.
- Язык интерфейса и документации — русский; mono/id — латиница.

## Версия принятого стандарта

- Устав LABS: **labs 0.1**; стандарт: **lab-standards 0.1-draft**.
- Изменения стандарта — через PR в эталон (mat.lab.proto-2) и синхронизацию копий.

## Грабли (см. эталон: mat.lab.proto-2 AGENTS.md §4)

- `npx tsc` качает мусорный пакет — только `npm run typecheck`.
- Build без `npm ci` падает (`vite: not found`).
- Токен GitHub App без `workflows` не пушит `.github/workflows/*` — кладём в `workflows-updates/`.
- sparticuz вне Lambda: распаковка al2023.tar.br + LD_LIBRARY_PATH (решено в visual-check.mjs).
