# labs-rng

Общий детерминированный ГПСЧ экосистемы **LABS** (стандарт §3: seed-привязка всего случайного).

## Использование

Скопировать `src/rng.ts` в свой проект (пакет без зависимостей):

```ts
import { mulberry32, tri, gauss, pick, randomSeed } from "./rng";

const r = mulberry32(42); // детерминированно по seed
const v = tri(r); // треугольное −1…1 (вариация)
const g = gauss(r); // гаусс N(0,1)
const c = pick(r, ["a", "b"]); // случайный элемент
const s = randomSeed(); // seed 0…9999 (конвенция LABS)
```

## Семантика

- `mulberry32(seed)` — идентична `src/lib/procmat/variation.ts` (mat.lab.proto-2) и совместима
  с mat.lab.proto-1 (`makeRng`). Один seed — одна последовательность во всех лабораториях.
- Seed — целое 0…9999 (конвенция LABS, поле seed в схемах данных).
