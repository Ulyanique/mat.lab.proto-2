import type { NodeDef, ParamDef, SocketDef, ParamValue } from "./types";

/* ---------- конструкторы описаний ---------- */
const fl = (
  key: string,
  label: string,
  def: number,
  min: number,
  max: number,
  step = 0.01,
  vary: ParamDef["vary"] = "abs",
  group?: string,
): ParamDef => ({ key, label, kind: "float", default: def, min, max, step, vary, group });
const it = (
  key: string,
  label: string,
  def: number,
  min: number,
  max: number,
  vary: ParamDef["vary"] = "rel",
): ParamDef => ({ key, label, kind: "int", default: def, min, max, step: 1, vary });
const bo = (key: string, label: string, def: boolean, group?: string): ParamDef => ({
  key,
  label,
  kind: "bool",
  default: def,
  vary: "none",
  group,
});
const en = (key: string, label: string, options: string[], def?: string, group?: string): ParamDef => ({
  key,
  label,
  kind: "enum",
  options,
  default: def ?? options[0],
  vary: "none",
  group,
});
const co = (key: string, label: string, def: string, group?: string): ParamDef => ({
  key,
  label,
  kind: "color",
  default: def,
  group,
});
const seed = (): ParamDef => ({
  key: "seed",
  label: "Seed",
  kind: "int",
  default: 1,
  min: 0,
  max: 9999,
  step: 1,
  vary: "none",
});
const sf = (name: string, label: string, def: number, min = 0, max = 1, step = 0.01): SocketDef => ({
  name,
  label,
  type: "f",
  default: def,
  min,
  max,
  step,
});
const sc = (name: string, label: string, def: string): SocketDef => ({ name, label, type: "c", default: def });
const sv = (name = "uv", label = "UV"): SocketDef => ({ name, label, type: "v" });
const of = (name: string, label: string): SocketDef => ({ name, label, type: "f" });
const oc = (name: string, label: string): SocketDef => ({ name, label, type: "c" });
const ov = (name: string, label: string): SocketDef => ({ name, label, type: "v" });

const S = (n: number) => it("scaleX", "Масштаб X", n, 1, 1024);
const S2 = (n: number) => it("scaleY", "Масштаб Y", n, 1, 1024);

export const CATEGORIES = ["Вход", "Координаты", "Шум", "Паттерн", "Математика", "Цвет", "Фильтр", "Выход"] as const;

export const RAMP_MAX = 8;

const defs: NodeDef[] = [
  /* ---------------- Вход ---------------- */
  {
    type: "input.value",
    label: "Значение",
    category: "Вход",
    desc: "Константа",
    inputs: [],
    outputs: [of("value", "Значение")],
    params: [fl("value", "Значение", 0.5, -4, 4, 0.001)],
    code: "$$value = @value;",
  },
  {
    type: "input.time",
    label: "Время",
    category: "Вход",
    desc: "Секунды анимации (t). В freeze-режиме — фиксированное значение; делает материал анимированным",
    inputs: [],
    outputs: [of("t", "Время, с")],
    params: [],
    code: "$$t = u_time;",
  },
  {
    type: "input.color",
    label: "Цвет",
    category: "Вход",
    desc: "Константный цвет",
    inputs: [],
    outputs: [oc("color", "Цвет")],
    params: [co("color", "Цвет", "#808080")],
    code: "$$color = @color;",
  },

  /* ---------------- Координаты ---------------- */
  {
    type: "uv.transform",
    label: "Трансформ UV",
    category: "Координаты",
    desc: "Масштаб (целый — сохраняет тайлинг), сдвиг, обмен осей",
    inputs: [sv()],
    outputs: [ov("uv", "UV")],
    params: [
      it("scaleX", "Масштаб X", 1, 1, 64),
      it("scaleY", "Масштаб Y", 1, 1, 64),
      fl("offX", "Сдвиг X", 0, 0, 1),
      fl("offY", "Сдвиг Y", 0, 0, 1),
      bo("swap", "Поменять оси X↔Y", false),
    ],
    code: "{ vec2 t = $uv; if (@swap == 1) t = t.yx; $$uv = t * vec2(@scaleX, @scaleY) + vec2(@offX, @offY); }",
  },
  {
    type: "uv.shift",
    label: "Сдвиг UV по ID",
    category: "Координаты",
    desc: "Случайный сдвиг по значению (например ID плитки)",
    inputs: [sv(), sf("amount", "ID", 0)],
    outputs: [ov("uv", "UV")],
    params: [fl("strength", "Сила", 1, 0, 4)],
    code: "$$uv = $uv + vec2($amount, fract($amount * 7.31)) * @strength;",
  },
  {
    type: "uv.scroll",
    label: "Прокрутка UV",
    category: "Координаты",
    desc: "Движение поля со временем (тайлов в секунду, отрицательная — в обратную сторону). Свяжите t с узлом «Время»",
    inputs: [sv(), { ...sf("t", "Время, с", 0, 0, 3600, 0.1), vary: "none" }],
    outputs: [ov("uv", "UV")],
    params: [
      fl("speedX", "Скорость X, тайлов/с", 0.05, -2, 2, 0.001, "none"),
      fl("speedY", "Скорость Y, тайлов/с", 0, -2, 2, 0.001, "none"),
    ],
    code: "{ vec2 o = vec2(fract($t * @speedX), fract($t * @speedY)); $$uv = $uv + o; }",
  },
  {
    type: "warp.noise",
    label: "Искажение шумом",
    category: "Координаты",
    desc: "Доменное искажение тайлящимся fBm",
    inputs: [sv()],
    outputs: [ov("uv", "UV")],
    params: [
      it("scale", "Масштаб", 3, 1, 64),
      fl("amount", "Амплитуда", 0.05, 0, 0.5, 0.001),
      it("octaves", "Октавы", 3, 1, 6, "none"),
      seed(),
    ],
    code: "$$uv = warpNoise($uv, ivec2(@scale), @amount, @octaves, @seed);",
  },
  {
    type: "warp.by",
    label: "Искажение по полю",
    category: "Координаты",
    desc: "Сдвигает UV по значениям двух скалярных полей",
    inputs: [sv(), sf("x", "X", 0.5), sf("y", "Y", 0.5)],
    outputs: [ov("uv", "UV")],
    params: [fl("amount", "Амплитуда", 0.05, -1, 1, 0.001)],
    code: "$$uv = $uv + vec2($x - 0.5, $y - 0.5) * 2.0 * @amount;",
  },

  /* ---------------- Шум ---------------- */
  {
    type: "noise.fbm",
    label: "Шум fBm",
    category: "Шум",
    desc: "Тайлящийся шум Перлина (fBm / ridged / billow)",
    inputs: [sv()],
    outputs: [of("value", "Значение")],
    params: [
      S(4),
      S2(4),
      it("octaves", "Октавы", 5, 1, 10, "none"),
      fl("gain", "Затухание", 0.5, 0.1, 0.9),
      en("type", "Тип", ["fbm", "ridged", "billow"]),
      fl("contrast", "Контраст", 1.5, 0.2, 4),
      seed(),
    ],
    code: "$$value = fbmNoise($uv, ivec2(@scaleX, @scaleY), @octaves, @gain, @seed, @type, @contrast);",
  },
  {
    type: "noise.cellular",
    label: "Клеточный (Вороной)",
    category: "Шум",
    desc: "Расстояние, рёбра, дистанция до границы, ID ячейки",
    inputs: [sv()],
    outputs: [of("dist", "Дистанция"), of("edge", "F2−F1"), of("border", "Граница"), of("id", "ID")],
    params: [
      S(6),
      S2(6),
      fl("jitter", "Хаос", 1, 0, 1),
      en("metric", "Метрика", ["euclid", "manhattan", "chebyshev"]),
      seed(),
    ],
    code: "{ Vor v = voronoi($uv, ivec2(@scaleX, @scaleY), @jitter, @seed, @metric); $$dist = clamp(v.f1, 0.0, 1.0); $$edge = clamp((v.f2 - v.f1) * 1.5, 0.0, 1.0); $$border = clamp(v.border * 2.0, 0.0, 1.0); $$id = v.id; }",
  },
  {
    type: "noise.grain",
    label: "Зерно",
    category: "Шум",
    desc: "Белый шум на сетке заданной плотности",
    inputs: [sv()],
    outputs: [of("value", "Значение")],
    params: [it("scale", "Плотность", 512, 8, 4096), bo("smooth", "Сглаживание", false), seed()],
    code:
      "{ vec2 gp = $uv * float(@scale); ivec2 per = ivec2(@scale); vec2 fl0 = floor(gp); ivec2 i0 = ivec2(fl0); " +
      "if (@smooth == 1) { vec2 f = gp - fl0; f = f * f * (3.0 - 2.0 * f); " +
      "float a = hash3(wrapc(i0, per), @seed).x; float b = hash3(wrapc(i0 + ivec2(1, 0), per), @seed).x; " +
      "float c = hash3(wrapc(i0 + ivec2(0, 1), per), @seed).x; float d = hash3(wrapc(i0 + ivec2(1, 1), per), @seed).x; " +
      "$$value = mix(mix(a, b, f.x), mix(c, d, f.x), f.y); } else { $$value = hash3(wrapc(i0, per), @seed).x; } }",
  },
  {
    type: "noise.scratches",
    label: "Царапины",
    category: "Шум",
    desc: "Случайные тонкие линии с заданным направлением",
    inputs: [sv()],
    outputs: [of("value", "Значение")],
    params: [
      it("scale", "Плотность сетки", 16, 2, 128),
      fl("density", "Количество", 0.5, 0, 1),
      fl("length", "Длина", 0.6, 0.1, 1),
      fl("width", "Толщина", 0.03, 0.002, 0.2, 0.001),
      fl("angle", "Угол°", 0, 0, 180, 1),
      fl("spread", "Разброс угла", 1, 0, 1),
      seed(),
    ],
    code: "$$value = scratchField($uv, @scale, @density, @length, @width, radians(@angle), @spread, @seed);",
  },
  {
    type: "noise.spots",
    label: "Пятна / купола",
    category: "Шум",
    desc: "Случайные круги: поры, капли, пузыри, вкрапления",
    inputs: [sv()],
    outputs: [of("mask", "Маска"), of("dome", "Купол"), of("id", "ID")],
    params: [
      S(8),
      S2(8),
      fl("density", "Количество", 0.6, 0, 1),
      fl("rmin", "Радиус мин", 0.1, 0.01, 0.5),
      fl("rmax", "Радиус макс", 0.35, 0.01, 0.5),
      fl("soft", "Мягкость", 0.2, 0.01, 1),
      seed(),
    ],
    code: "{ float m, d, i; spotField($uv, ivec2(@scaleX, @scaleY), @density, @rmin, @rmax, @soft, @seed, m, d, i); $$mask = m; $$dome = d; $$id = i; }",
  },

  /* ---------------- Паттерн ---------------- */
  {
    type: "pattern.bricks",
    label: "Кирпич / плитка",
    category: "Паттерн",
    desc: "Кладка со швами, фаской, ID и локальными UV",
    inputs: [sv()],
    outputs: [of("mask", "Маска"), of("height", "Высота"), of("id", "ID"), ov("local", "Локальные UV")],
    params: [
      it("cols", "Колонки", 4, 1, 64),
      it("rows", "Ряды", 8, 1, 128),
      fl("offset", "Смещение рядов", 0.5, 0, 1),
      fl("mortar", "Шов", 0.012, 0, 0.1, 0.001),
      fl("bevel", "Фаска", 0.01, 0.0001, 0.1, 0.001),
      seed(),
    ],
    code: "{ float m, h, i; vec2 l; brickPattern($uv, @cols, @rows, @offset, @mortar, @bevel, @seed, m, h, i, l); $$mask = m; $$height = h; $$id = i; $$local = l; }",
  },
  {
    type: "pattern.weave",
    label: "Ткань (плетение)",
    category: "Паттерн",
    desc: "Полотняное и саржевое плетение нитей",
    inputs: [sv()],
    outputs: [of("height", "Высота"), of("warp", "Основа"), of("tint", "Тон нити"), of("along", "Вдоль нити")],
    params: [
      it("count", "Нитей", 32, 4, 256),
      en("weave", "Плетение", ["plain", "twill"]),
      fl("roundness", "Профиль нити", 0.7, 0.2, 2),
      seed(),
    ],
    code: "{ float h, w, t, a; weavePattern($uv, @count, @weave, @roundness, @seed, h, w, t, a); $$height = h; $$warp = w; $$tint = t; $$along = a; }",
  },
  {
    type: "pattern.wood",
    label: "Древесные кольца",
    category: "Паттерн",
    desc: "Годичные кольца: профиль и ID кольца. Период по X — целое число колец",
    inputs: [sv()],
    outputs: [of("ring", "Кольцо"), of("id", "ID кольца")],
    params: [
      it("rings", "Кольца", 12, 2, 60),
      fl("warp", "Искажение", 1.2, 0, 4),
      fl("bow", "Арки", 2, 0, 8),
      fl("shape", "Контраст колец", 2.5, 0.5, 8),
      seed(),
    ],
    code: "{ float p, r; woodPattern($uv, @rings, @warp, @bow, @shape, @seed, p, r); $$ring = p; $$id = r; }",
  },
  {
    type: "gradient.linear",
    label: "Линейный градиент",
    category: "Паттерн",
    desc: "Пила / треугольник / синус / рамп вдоль оси",
    inputs: [sv()],
    outputs: [of("value", "Значение")],
    params: [
      en("axis", "Ось", ["x", "y"]),
      en("mode", "Форма", ["saw", "tri", "sine", "ramp"], "tri"),
      it("freq", "Частота", 1, 1, 64),
      fl("phase", "Фаза", 0, 0, 1),
    ],
    code:
      "{ float t = ((@axis == 0) ? $uv.x : $uv.y) * float(@freq) + @phase; float r; " +
      "if (@mode == 0) r = fract(t); else if (@mode == 1) r = 1.0 - abs(2.0 * fract(t) - 1.0); " +
      "else if (@mode == 2) r = 0.5 + 0.5 * sin(TAU * t); else r = clamp(t, 0.0, 1.0); $$value = r; }",
  },

  /* ---------------- Математика ---------------- */
  {
    type: "math.op",
    label: "Математика",
    category: "Математика",
    desc: "Операция над двумя значениями",
    inputs: [sf("a", "A", 0.5, -4, 4, 0.001), sf("b", "B", 0.5, -4, 4, 0.001)],
    outputs: [of("value", "Значение")],
    params: [
      en("op", "Операция", ["add", "sub", "mul", "div", "min", "max", "pow", "diff", "mod", "avg"]),
      bo("clamp", "Ограничить 0..1", false),
    ],
    code:
      "{ float r; int o = @op; float a = $a; float b = $b; " +
      "if (o == 0) r = a + b; else if (o == 1) r = a - b; else if (o == 2) r = a * b; " +
      "else if (o == 3) r = a / ((abs(b) < 1e-4) ? 1e-4 : b); else if (o == 4) r = min(a, b); else if (o == 5) r = max(a, b); " +
      "else if (o == 6) r = pow(max(a, 0.0), b); else if (o == 7) r = abs(a - b); else if (o == 8) r = mod(a, max(b, 1e-4)); else r = 0.5 * (a + b); " +
      "$$value = (@clamp == 1) ? clamp(r, 0.0, 1.0) : r; }",
  },
  {
    type: "math.levels",
    label: "Уровни",
    category: "Математика",
    desc: "Входной диапазон, гамма, выходной диапазон",
    inputs: [sf("in", "Вход", 0.5, -4, 4, 0.001)],
    outputs: [of("value", "Значение")],
    params: [
      fl("inLow", "Вход мин", 0, -1, 2, 0.001),
      fl("inHigh", "Вход макс", 1, -1, 2, 0.001),
      fl("gamma", "Гамма", 1, 0.1, 5),
      fl("outLow", "Выход мин", 0, -1, 2, 0.001),
      fl("outHigh", "Выход макс", 1, -1, 2, 0.001),
      bo("clamp", "Ограничить", true),
    ],
    code:
      "{ float t = ($in - @inLow) / ((abs(@inHigh - @inLow) < 1e-5) ? 1e-5 : (@inHigh - @inLow)); if (@clamp == 1) t = clamp(t, 0.0, 1.0); " +
      "t = pow(max(t, 0.0), 1.0 / max(@gamma, 1e-3)); $$value = mix(@outLow, @outHigh, t); }",
  },
  {
    type: "math.invert",
    label: "Инверсия",
    category: "Математика",
    inputs: [sf("in", "Вход", 0.5)],
    outputs: [of("value", "Значение")],
    params: [],
    code: "$$value = 1.0 - $in;",
  },
  {
    type: "math.threshold",
    label: "Порог",
    category: "Математика",
    desc: "Сглаженная ступень",
    inputs: [sf("in", "Вход", 0.5)],
    outputs: [of("value", "Значение")],
    params: [fl("edge", "Порог", 0.5, 0, 1, 0.001), fl("soft", "Мягкость", 0.02, 0, 0.5, 0.001)],
    code: "$$value = smoothstep(@edge - @soft - 1e-5, @edge + @soft + 1e-5, $in);",
  },
  {
    type: "math.band",
    label: "Полоса",
    category: "Математика",
    desc: "Выделяет значения возле центра (жилы, трещины)",
    inputs: [sf("in", "Вход", 0.5)],
    outputs: [of("value", "Значение")],
    params: [
      fl("center", "Центр", 0.5, 0, 1, 0.001),
      fl("width", "Ширина", 0.03, 0, 0.5, 0.001),
      fl("soft", "Мягкость", 0.02, 0, 0.5, 0.001),
    ],
    code: "$$value = 1.0 - smoothstep(@width, @width + @soft + 1e-5, abs($in - @center));",
  },
  {
    type: "math.wave",
    label: "Волна",
    category: "Математика",
    desc: "Периодическая функция от входа (целая частота — тайлится)",
    inputs: [sf("in", "Вход", 0.5)],
    outputs: [of("value", "Значение")],
    params: [
      it("freq", "Частота", 4, 1, 128),
      fl("phase", "Фаза", 0, 0, 1),
      en("shape", "Форма", ["saw", "tri", "sine", "pulse"], "tri"),
      fl("power", "Степень", 1, 0.2, 8),
    ],
    code:
      "{ float t = fract($in * float(@freq) + @phase); float r; if (@shape == 0) r = t; else if (@shape == 1) r = 1.0 - abs(2.0 * t - 1.0); " +
      "else if (@shape == 2) r = 0.5 + 0.5 * sin(TAU * t); else r = step(t, 0.5); $$value = pow(clamp(r, 0.0, 1.0), @power); }",
  },

  /* ---------------- Цвет ---------------- */
  {
    type: "color.ramp",
    label: "Цветовой рамп",
    category: "Цвет",
    desc: "Скаляр → цвет по градиенту (интерполяция в линейном RGB)",
    inputs: [sf("in", "Вход", 0.5)],
    outputs: [oc("color", "Цвет")],
    params: [
      {
        key: "ramp",
        label: "Градиент",
        kind: "ramp",
        default: [
          { p: 0, c: "#000000" },
          { p: 1, c: "#ffffff" },
        ],
      },
      en("interp", "Интерполяция", ["linear", "constant", "smooth"]),
    ],
    code: "$$color = rampEval(@ramp, @ramp_n, $in, @interp);",
  },
  {
    type: "color.mix",
    label: "Смешение",
    category: "Цвет",
    desc: "Смешивание цветов с режимами наложения",
    inputs: [sc("a", "A", "#808080"), sc("b", "B", "#ffffff"), sf("fac", "Фактор", 0.5)],
    outputs: [oc("color", "Цвет")],
    params: [
      en("mode", "Режим", [
        "mix",
        "add",
        "sub",
        "multiply",
        "screen",
        "overlay",
        "softlight",
        "difference",
        "darken",
        "lighten",
      ]),
      bo("clamp", "Ограничить 0..1", true),
    ],
    code: "{ vec3 r = blendMode($a, $b, @mode); vec3 m = mix($a, r, clamp($fac, 0.0, 1.0)); $$color = (@clamp == 1) ? clamp(m, 0.0, 1.0) : max(m, 0.0); }",
  },
  {
    type: "color.adjust",
    label: "Коррекция цвета",
    category: "Цвет",
    desc: "Тон, насыщенность, яркость, контраст, гамма",
    inputs: [sc("in", "Цвет", "#808080")],
    outputs: [oc("color", "Цвет")],
    params: [
      fl("hue", "Тон", 0, -0.5, 0.5, 0.001),
      fl("sat", "Насыщенность", 1, 0, 3),
      fl("val", "Яркость", 1, 0, 3),
      fl("contrast", "Контраст", 1, 0, 3),
      fl("gamma", "Гамма", 1, 0.2, 3),
    ],
    code:
      "{ vec3 h = rgb2hsv(max($in, 0.0)); h.x = fract(h.x + @hue); h.y = clamp(h.y * @sat, 0.0, 1.0); h.z *= @val; vec3 c = hsv2rgb(h); " +
      "c = (c - 0.5) * @contrast + 0.5; $$color = pow(max(c, 0.0), vec3(1.0 / @gamma)); }",
  },
  {
    type: "color.split",
    label: "Разделить RGB",
    category: "Цвет",
    inputs: [sc("in", "Цвет", "#808080")],
    outputs: [of("r", "R"), of("g", "G"), of("b", "B"), of("l", "Яркость")],
    params: [],
    code: "$$r = $in.r; $$g = $in.g; $$b = $in.b; $$l = luma($in);",
  },
  {
    type: "color.combine",
    label: "Собрать RGB",
    category: "Цвет",
    inputs: [sf("r", "R", 0), sf("g", "G", 0), sf("b", "B", 0)],
    outputs: [oc("color", "Цвет")],
    params: [],
    code: "$$color = vec3($r, $g, $b);",
  },

  /* ---------------- Фильтр ---------------- */
  {
    type: "filter.blur",
    label: "Размытие",
    category: "Фильтр",
    desc: "Сглаживание поля (9 отсчётов, радиус в пикселях при 1024)",
    inputs: [sf("in", "Вход", 0.5)],
    outputs: [of("value", "Значение")],
    params: [fl("radius", "Радиус px", 4, 0.5, 64, 0.1)],
    taps: {
      input: "in",
      radius: "radius",
      offsets: [
        [0, 0],
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
        [0.7071, 0.7071],
        [-0.7071, 0.7071],
        [0.7071, -0.7071],
        [-0.7071, -0.7071],
      ],
    },
    code: (c) =>
      `${c.o("value")} = ${c.t(0)} * 0.25 + (${c.t(1)} + ${c.t(2)} + ${c.t(3)} + ${c.t(4)}) * 0.125 + (${c.t(5)} + ${c.t(6)} + ${c.t(7)} + ${c.t(8)}) * 0.0625;`,
  },
  {
    type: "filter.curvature",
    label: "Кривизна",
    category: "Фильтр",
    desc: "Выпуклости и впадины карты высот (износ рёбер, грязь в щелях)",
    inputs: [sf("in", "Высота", 0.5)],
    outputs: [of("convex", "Выпуклое"), of("concave", "Вогнутое"), of("slope", "Наклон")],
    params: [fl("radius", "Радиус px", 2, 0.5, 32, 0.1), fl("strength", "Сила", 6, 0.1, 60, 0.1)],
    taps: {
      input: "in",
      radius: "radius",
      offsets: [
        [0, 0],
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ],
    },
    code: (c) =>
      `{ float lap = ${c.t(1)} + ${c.t(2)} + ${c.t(3)} + ${c.t(4)} - 4.0 * ${c.t(0)}; ` +
      `${c.o("convex")} = clamp(-lap * ${c.p("strength")}, 0.0, 1.0); ${c.o("concave")} = clamp(lap * ${c.p("strength")}, 0.0, 1.0); ` +
      `${c.o("slope")} = clamp(length(vec2(${c.t(1)} - ${c.t(2)}, ${c.t(3)} - ${c.t(4)})) * ${c.p("strength")} * 0.5, 0.0, 1.0); }`,
  },
  {
    type: "filter.ao",
    label: "Окклюзия (AO)",
    category: "Фильтр",
    desc: "Приближённая затенённость по карте высот",
    inputs: [sf("in", "Высота", 0.5)],
    outputs: [of("ao", "AO")],
    params: [fl("radius", "Радиус px", 12, 1, 96, 0.5), fl("strength", "Сила", 2, 0, 12)],
    taps: {
      input: "in",
      radius: "radius",
      offsets: [
        [0, 0],
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
        [0.7071, 0.7071],
        [-0.7071, 0.7071],
        [0.7071, -0.7071],
        [-0.7071, -0.7071],
        [2, 0],
        [-2, 0],
        [0, 2],
        [0, -2],
      ],
    },
    code: (c) => {
      let s = "0.0";
      for (let k = 1; k <= 12; k++) s += ` + max(${c.t(k)} - ${c.t(0)}, 0.0)`;
      return `${c.o("ao")} = 1.0 - clamp((${s}) / 12.0 * ${c.p("strength")} * 3.0, 0.0, 1.0);`;
    },
  },

  /* ---------------- Выход ---------------- */
  {
    type: "output",
    label: "Выход материала",
    category: "Выход",
    desc: "PBR-каналы и физические параметры",
    inputs: [
      sc("baseColor", "Базовый цвет", "#808080"),
      sf("roughness", "Шероховатость", 0.5),
      sf("metalness", "Металличность", 0),
      sf("height", "Высота", 0.5),
      sf("ao", "AO", 1),
      sc("emission", "Эмиссия", "#000000"),
      sf("opacity", "Непрозрачность", 1),
      sf("transmission", "Пропускание", 0),
      sf("thickness", "Толщина (м)", 0.5, 0, 5, 0.01),
      sf("clearcoat", "Лак", 0),
      sf("clearcoatRoughness", "Шерох. лака", 0.05),
    ],
    outputs: [],
    params: [
      fl("ior", "IOR", 1.5, 1, 2.6, 0.001, "abs", "Оптика"),
      fl("specularIntensity", "Интенсивность блика", 1, 0, 1, 0.01, "none", "Оптика"),
      co("attenuationColor", "Цвет поглощения", "#ffffff", "Оптика"),
      fl("attenuationDistance", "Дистанция поглощения", 100, 0.01, 100, 0.01, "rel", "Оптика"),
      fl("dispersion", "Дисперсия", 0, 0, 10, 0.01, "none", "Оптика"),
      fl("iridescence", "Иризация", 0, 0, 1, 0.01, "none", "Оптика"),
      fl("iridescenceIOR", "IOR плёнки", 1.3, 1, 2.5, 0.01, "none", "Оптика"),
      fl("iridMin", "Толщина плёнки мин (нм)", 100, 0, 1200, 1, "none", "Оптика"),
      fl("iridMax", "Толщина плёнки макс (нм)", 400, 0, 1200, 1, "none", "Оптика"),
      fl("heightScale", "Глубина рельефа", 0.02, 0, 0.3, 0.001, "abs", "Рельеф"),
      fl("normalStrength", "Сила нормалей", 1, 0, 3, 0.01, "none", "Рельеф"),
      fl("emissionStrength", "Сила эмиссии", 1, 0, 40, 0.1, "abs", "Эмиссия"),
      fl("sheen", "Ворс (sheen)", 0, 0, 1, 0.01, "none", "Поверхность"),
      fl("sheenRoughness", "Шерох. ворса", 0.5, 0, 1, 0.01, "none", "Поверхность"),
      co("sheenColor", "Цвет ворса", "#ffffff", "Поверхность"),
      fl("anisotropy", "Анизотропия", 0, 0, 1, 0.01, "none", "Поверхность"),
      fl("anisotropyRotation", "Поворот анизотропии°", 0, 0, 180, 1, "none", "Поверхность"),
      fl("density", "Плотность (кг/м³)", 0, 0, 25000, 1, "none", "Материал"),
      en("alphaMode", "Режим альфы", ["opaque", "blend", "mask"], "opaque", "Прозрачность"),
      fl("alphaCutoff", "Порог альфы", 0.5, 0, 1, 0.01, "none", "Прозрачность"),
      bo("doubleSided", "Двусторонний", false, "Прозрачность"),
    ],
  },
];

export const NODE_DEFS: Record<string, NodeDef> = Object.fromEntries(defs.map((d) => [d.type, d]));
export const NODE_LIST = defs;

export function getDef(type: string): NodeDef {
  const d = NODE_DEFS[type];
  if (!d) throw new Error(`Неизвестный тип узла: ${type}`);
  return d;
}

/** значения по умолчанию для параметров и несвязанных входов */
export function defaultValue(def: NodeDef, key: string): ParamValue | undefined {
  const p = def.params.find((x) => x.key === key);
  if (p) return p.default;
  const s = def.inputs.find((x) => x.name === key);
  if (s && s.type !== "v") return s.default ?? (s.type === "c" ? "#808080" : 0);
  return undefined;
}

export function defaultParams(def: NodeDef): Record<string, ParamValue> {
  const r: Record<string, ParamValue> = {};
  for (const p of def.params) r[p.key] = JSON.parse(JSON.stringify(p.default));
  for (const s of def.inputs) if (s.type !== "v") r[s.name] = s.default ?? (s.type === "c" ? "#808080" : 0);
  return r;
}
