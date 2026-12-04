# labs-ui-tokens

Единые токены оформления экосистемы **LABS** (стандарт `docs/lab-standards.md` §5.1).

## Использование

1. Скопировать `tokens.css` в `src/index.css` проекта (или импортировать).
2. В `main.tsx` подключить шрифты (инлайнятся в single-file сборку):

```ts
import "@fontsource-variable/inter";
import "@fontsource/jetbrains-mono/400.css";
import "@fontsource/jetbrains-mono/500.css";
```

3. Задать акцент лаборатории: `--color-acc` (mat.lab — оранжевый `#ff7a1a`; parts.lab — свой).

## Содержимое

- `@theme` Tailwind 4: поверхности bg0…bg3, линии, текст fg/dim/mute, акцент, шрифты Inter Variable + JetBrains Mono.
- Базовые элементы: кнопки 24px radius 0 (`.on`/`.acc`/`.ghost`), поля ввода, `.lbl`/`.mono`, слайдеры `.slim`, скроллбары, focus-visible.
