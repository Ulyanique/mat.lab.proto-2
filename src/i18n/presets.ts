import type { Language } from "./index";

/**
 * Built-in preset display names (83 procmat/1 library materials + 20 parts.lab coatings).
 * Graph data (`graph.name`, `graph.id`, JSON/ZIP exports) and custom user names are never mutated:
 * a name is translated only when `id` is a known preset and `name` still equals its original Russian preset name.
 */
export const PRESET_RU_EN: Readonly<Record<string, readonly [ru: string, en: string]>> = {
  // Wood (8)
  "wood.oak": ["Дуб", "Oak"],
  "wood.walnut": ["Орех", "Walnut"],
  "wood.pine": ["Сосна", "Pine"],
  "wood.birch": ["Берёза", "Birch"],
  "wood.cherry": ["Вишня", "Cherry"],
  "wood.ebony": ["Эбен", "Ebony"],
  "wood.planks": ["Паркетная доска", "Parquet planks"],
  "wood.weathered": ["Старая доска", "Weathered planks"],

  // Metal (17)
  "metal.gold": ["Золото", "Gold"],
  "metal.silver": ["Серебро", "Silver"],
  "metal.copper": ["Медь", "Copper"],
  "metal.brass": ["Латунь", "Brass"],
  "metal.aluminum": ["Алюминий шлифованный", "Brushed aluminum"],
  "metal.steel": ["Нержавеющая сталь", "Stainless steel"],
  "metal.chrome": ["Хром", "Chrome"],
  "metal.titanium": ["Титан", "Titanium"],
  "metal.blued": ["Воронёная сталь", "Blued steel"],
  "metal.castiron": ["Чугун", "Cast iron"],
  "metal.galvanized": ["Оцинкованная сталь", "Galvanized steel"],
  "metal.hammered": ["Чеканная медь", "Hammered copper"],
  "metal.rust": ["Ржавое железо", "Rusted iron"],
  "metal.patina": ["Медь с патиной", "Patinated copper"],
  "metal.corrugated": ["Рифлёное железо", "Corrugated iron"],
  "metal.carbon": ["Углеродное волокно", "Carbon fiber"],
  "metal.foil": ["Мятая фольга", "Crumpled foil"],

  // Glass and liquids (15)
  "glass.clear": ["Стекло прозрачное", "Clear glass"],
  "glass.frosted": ["Стекло матовое", "Frosted glass"],
  "glass.bottle": ["Стекло бутылочное", "Bottle glass"],
  "glass.amber": ["Стекло янтарное", "Amber glass"],
  "glass.cobalt": ["Стекло кобальтовое", "Cobalt glass"],
  "glass.reeded": ["Рифлёное стекло", "Reeded glass"],
  "glass.cathedral": ["Стекло узорчатое", "Cathedral glass"],
  "glass.drops": ["Капли на стекле", "Raindrops on glass"],
  "liquid.water": ["Вода", "Water"],
  "liquid.sea": ["Морская вода", "Sea water"],
  "glass.ice": ["Лёд", "Ice"],
  "glass.frost": ["Иней", "Frost"],
  "glass.bubble": ["Мыльный пузырь", "Soap bubble"],
  "glass.honey": ["Мёд / янтарь", "Honey / amber"],
  "glass.crystal": ["Кристалл (алмаз)", "Crystal (diamond)"],

  // Stone and construction (16)
  "stone.granite": ["Гранит", "Granite"],
  "stone.carrara": ["Мрамор Каррара", "Carrara marble"],
  "stone.nero": ["Мрамор Неро Маркина", "Nero Marquina marble"],
  "stone.verde": ["Мрамор зелёный", "Green marble"],
  "stone.basalt": ["Базальт", "Basalt"],
  "stone.sandstone": ["Песчаник", "Sandstone"],
  "stone.slate": ["Сланец", "Slate"],
  "stone.concrete": ["Бетон", "Concrete"],
  "stone.asphalt": ["Асфальт", "Asphalt"],
  "stone.cobble": ["Брусчатка", "Cobblestone"],
  "stone.brick": ["Кирпичная кладка", "Brickwork"],
  "stone.subway": ["Плитка метро (белая)", "Subway tile (white)"],
  "stone.terracotta": ["Плитка терракотовая", "Terracotta tile"],
  "stone.blacktile": ["Плитка чёрная глянцевая", "Glossy black tile"],
  "stone.terrazzo": ["Терраццо", "Terrazzo"],
  "stone.plaster": ["Штукатурка", "Plaster"],

  // Earth and fuel (8)
  "earth.coal": ["Уголь", "Coal"],
  "earth.embers": ["Раскалённый уголь", "Glowing embers"],
  "earth.lava": ["Лава", "Lava"],
  "earth.soil": ["Земля", "Soil"],
  "earth.sand": ["Песок", "Sand"],
  "earth.gravel": ["Галька", "Gravel"],
  "earth.snow": ["Снег", "Snow"],
  "earth.cracked": ["Растрескавшаяся земля", "Cracked earth"],

  // Fabric, leather and plastic (15)
  "leather.brown": ["Кожа коричневая", "Brown leather"],
  "leather.black": ["Кожа чёрная", "Black leather"],
  "leather.tan": ["Кожа светлая", "Tan leather"],
  "fabric.denim": ["Джинса", "Denim"],
  "fabric.linen": ["Лён", "Linen"],
  "fabric.velvet": ["Бархат", "Velvet"],
  "synth.rubber": ["Резина", "Rubber"],
  "synth.plastic": ["Пластик глянцевый", "Glossy plastic"],
  "synth.abs": ["Пластик матовый (ABS)", "Matte plastic (ABS)"],
  "synth.carpaint": ["Автоэмаль металлик", "Metallic car paint"],
  "synth.cardboard": ["Картон", "Cardboard"],
  "synth.cork": ["Пробка", "Cork"],
  "synth.wax": ["Воск (парафин)", "Wax (paraffin)"],
  "synth.porcelain": ["Фарфор", "Porcelain"],
  "synth.pearl": ["Жемчуг", "Pearl"],

  // Fire and emission (4)
  "fire.lava": ["Лава (текущий поток)", "Lava (flowing stream)"],
  "fire.methane": ["Пламя: метан (голубое)", "Flame: methane (blue)"],
  "fire.copper": ["Пламя: медь (зелёное)", "Flame: copper (green)"],
  "fire.potassium": ["Пламя: калий (фиолетовое)", "Flame: potassium (violet)"],

  // Coatings from parts.lab (20)
  "parts.aluminium": ["Алюминий, анод. (EN AW-6082)", "Anodized aluminum (EN AW-6082)"],
  "parts.bearing_ring": ["Сталь 100Cr6 / ШХ15, шлифованная", "Ground steel 100Cr6 / 52100"],
  "parts.bearing_steel": ["Сталь 100Cr6 / ШХ15, полированная", "Polished steel 100Cr6 / 52100"],
  "parts.black_oxide": ["Сталь, оксидирование (чёрное)", "Steel, black oxide"],
  "parts.brass": ["Латунь Л63 (CuZn37)", "Brass CuZn37"],
  "parts.ceramic_si3n4": ["Керамика Si₃N₄", "Silicon nitride ceramic Si₃N₄"],
  "parts.hdg": ["Сталь, горячее цинкование", "Steel, hot-dip galvanized"],
  "parts.nylon_blue": ["Полиамид PA6 (вставка, синий)", "Polyamide PA6 (blue insert)"],
  "parts.phosphate": ["Сталь, фосфатирование", "Steel, phosphate coating"],
  "parts.plain_steel": ["Сталь, светлая (без покрытия)", "Plain bright steel (uncoated)"],
  "parts.polyamide": ["Полиамид PA66-GF25", "Polyamide PA66-GF25"],
  "parts.rubber_fkm": ["Фторкаучук FKM 75 Sh A", "Fluoroelastomer FKM 75 Sh A"],
  "parts.rubber_nbr": ["Резина NBR 70 Sh A", "Nitrile rubber NBR 70 Sh A"],
  "parts.silicone_red": ["Силикон VMQ 70 Sh A, красный", "Silicone VMQ 70 Sh A, red"],
  "parts.stainless_440c": ["Нерж. сталь AISI 440C, полированная", "Polished stainless steel AISI 440C"],
  "parts.stainless_a2": ["Нерж. сталь A2-70 (AISI 304)", "Stainless steel A2-70 (AISI 304)"],
  "parts.steel_cage": ["Сталь листовая, штамповка", "Stamped sheet steel"],
  "parts.steel_plate": ["Сталь S235 (прокат)", "Rolled steel S235"],
  "parts.zinc_blue": ["Сталь, цинк белый (Zn8/A2C)", "Steel, white zinc (Zn8/A2C)"],
  "parts.zinc_yellow": ["Сталь, цинк жёлтый (Zn8/C)", "Steel, yellow zinc (Zn8/C)"],
};

export const VARIANT_EN: Readonly<Record<string, string>> = {
  "Светлый дуб": "Light oak",
  "Морёный дуб": "Bog oak",
  "Серый дуб": "Gray oak",
  "Светлый орех": "Light walnut",
  "Тёмный орех": "Dark walnut",
  "Белёная сосна": "Whitewashed pine",
  "Медовая сосна": "Honey pine",
  "Морёная доска": "Stained planks",
  "Светлая доска": "Light planks",
  "Розовое золото": "Rose gold",
  "Белое золото": "White gold",
  "Матовое золото": "Brushed gold",
  "Тёмная шлифованная сталь": "Dark brushed steel",
  "Титан шлифованный": "Brushed titanium",
  "Зелёное стекло": "Green glass",
  "Дымчатое стекло": "Smoked glass",
  "Голубое стекло": "Light blue glass",
  "Серый гранит": "Gray granite",
  "Красный гранит": "Red granite",
  "Чёрный гранит": "Black granite",
  "Розовый мрамор": "Pink marble",
  "Серый мрамор": "Gray marble",
  "Светлый кирпич": "Light brick",
  "Тёмный кирпич": "Dark brick",
  "Белый кирпич": "White brick",
  "Чёрная джинса": "Black denim",
  "Светлая джинса": "Light denim",
  "Синий бархат": "Blue velvet",
  "Изумрудный бархат": "Emerald velvet",
  "Чёрный бархат": "Black velvet",
  "Синий пластик": "Blue plastic",
  "Жёлтый пластик": "Yellow plastic",
  "Зелёный пластик": "Green plastic",
  "Красный металлик": "Metallic red",
  "Серебристый металлик": "Metallic silver",
  "Зелёный металлик": "Metallic green",
  "Чёрный металлик": "Metallic black",
  "Белая бумага": "White paper",
  "Чёрный жемчуг": "Black pearl",
  "Золотой жемчуг": "Golden pearl",
  "Медленная корка": "Slow crust",
  "Бурный поток": "Rapid flow",
};

/** Translate unmodified built-in preset names; preserve custom user names verbatim. */
export function translateMaterialName(language: Language, id: string, name: string): string {
  if (language !== "en") return name;
  if (!Object.prototype.hasOwnProperty.call(PRESET_RU_EN, id)) return name;
  const [ru, en] = PRESET_RU_EN[id];
  return name === ru ? en : name;
}

/** Translate built-in variant names on known presets; preserve custom user variant names verbatim. */
export function translateVariantName(language: Language, id: string, variantName: string): string {
  if (language !== "en") return variantName;
  if (!Object.prototype.hasOwnProperty.call(PRESET_RU_EN, id)) return variantName;
  return Object.prototype.hasOwnProperty.call(VARIANT_EN, variantName) ? VARIANT_EN[variantName] : variantName;
}
