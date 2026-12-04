# labs-export

Общие помощники экспорта экосистемы **LABS** (стандарт §6): единая реализация `download`
(revoke через 4 с), единое именование файлов `<base>[_map].<ext>`.

## Использование

Скопировать `src/export.ts` (без зависимостей):

```ts
import { download, fileBase, mapName } from "./export";

download(blob, `${fileBase("wood.oak")}.png`); // wood.oak.png
download(zip, `${fileBase(id)}_maps.zip`);
download(png, mapName(id, "normal")); // id_normal.png
```

Домены подключают свои форматы (mat: PNG-карты/ZIP/JSON; parts: STL/OBJ/GLB) поверх этих помощников.
