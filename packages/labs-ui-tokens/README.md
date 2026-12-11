# labs-ui-tokens

Единые токены оформления экосистемы **LABS** (`docs/labs/DECISIONS.md` D-3, D-5, D-10).

## Использование

1. Скопировать `tokens.css` в `src/index.css` проекта (или импортировать).
2. В `<head>` каждой HTML-страницы до первой отрисовки выставить `document.documentElement.dataset.theme` (`"dark" | "light"`) из `localStorage.getItem("lab.theme")` с откатом к `prefers-color-scheme` и `dark` (обёрнуто в `try/catch`).
3. В `main.tsx` подключить шрифты (инлайнятся в single-file сборку):

```ts
import "@fontsource-variable/inter";
import "@fontsource/jetbrains-mono/400.css";
import "@fontsource/jetbrains-mono/500.css";
```

## Содержимое

- `@theme` Tailwind 4 + `html[data-theme="light"]`: поверхности `bg0…bg3`, линии `line/line2`, текст `fg/dim/mute` (контраст WCAG 2.1 AA ≥ 4.5:1), акцент `acc`, контур фокуса `focus` (D-3/D-10: `#ff7a1a` в тёмной, `#b4390a` в светлой), семантика ошибок `err-*`, шрифты Inter Variable + JetBrains Mono.
- Базовые элементы: кнопки 24px radius 0 (`.on`/`.acc`/`.ghost`), поля ввода, `.lbl`/`.mono`, слайдеры `.slim`, скроллбары, `2px` `focus-visible`.
