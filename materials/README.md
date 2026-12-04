# Материалы (снапшот для обмена между лабораториями)

**Сгенерировано** командой `npm run export:library` из кода библиотеки
(`src/lib/procmat/library/`) — источник истины код. Не редактировать вручную:
правки будут потеряны при следующем экспорте.

- `<family.variant>.json` — один материал, схема `procmat/1` (см. `src/lib/procmat/README.md`).
- `index.json` — реестр (id, name, category, tags, file).

## Обмен с другими проектами

Эти файлы — контракт mat.lab ↔ parts.lab ↔ mat.lab.proto-1 (см. `docs/lab-standards.md`, §6).
Схемы `procmat/1` mat.lab.proto-1 (matgen) и proto-2 (procmat) различаются форматом входов
(`{node, out}` против `"id.out"`) и физикой (`phys`-блок против output-ноды) — конвертер
планируется, см. `docs/proto-1-exchange.md`. Общие физические поля (ior, transmission,
clearcoat, sheen, iridescence, attenuation) в обеих схемах совместимы.
