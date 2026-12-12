import { unzlibSync } from "three/addons/libs/fflate.module.js";

/**
 * Безбраузерный расчёт средних значений каналов PNG и буферов RGBA8 (LABS-017 / И-10).
 *
 * Поддерживает то, что выдают canvas и Baker: 8 и 16 бит на канал, серый (0), RGB (2),
 * серый + альфа (4), RGBA (6), без чересстрочной развёртки. Палитра (3) и чересстрочный
 * PNG отклоняются явно. Размер распакованного потока IDAT жёстко ограничен по IHDR
 * до вызова unzlibSync, поэтому «бомба» внутри IDAT не может выделить лишнюю память.
 */

export const PNG_LIMITS = {
  pixels: 4096 * 4096,
  inflated: 72_000_000,
} as const;

export interface PngMean {
  width: number;
  height: number;
  /** Средние значения каналов R, G, B в диапазоне 0..1 (без гамма-преобразования). */
  mean: [number, number, number];
  /** Средние значения каналов R, G, B после перевода sRGB → линейное пространство. */
  linearMean: [number, number, number];
}

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a] as const;
const COLOR_CHANNELS: Record<number, number> = { 0: 1, 2: 3, 4: 2, 6: 4 };

/** Перевод компоненты sRGB (0..1) в линейное пространство IEC 61966-2-1. */
export function srgbToLinear(c: number): number {
  const clamped = Math.min(1, Math.max(0, c));
  return clamped <= 0.04045 ? clamped / 12.92 : ((clamped + 0.055) / 1.055) ** 2.4;
}

/** Перевод компоненты из линейного пространства в sRGB (0..1). */
export function linearToSrgb(c: number): number {
  const clamped = Math.min(1, Math.max(0, c));
  return clamped <= 0.0031308 ? clamped * 12.92 : 1.055 * clamped ** (1 / 2.4) - 0.055;
}

const LINEAR8 = Float64Array.from({ length: 256 }, (_, i) => srgbToLinear(i / 255));

/** Линейное среднее RGB → #rrggbb в пространстве sRGB. */
export function linearMeanToHex(linearMean: readonly [number, number, number]): string {
  return (
    "#" +
    linearMean
      .map((channel) =>
        Math.round(Math.min(1, Math.max(0, linearToSrgb(channel))) * 255)
          .toString(16)
          .padStart(2, "0"),
      )
      .join("")
  );
}

/** Округление скалярного PBR-канала [0..1] до тысячных (как в приёмнике parts.lab.proto-3). */
export function roundChannel(value: number): number {
  return Math.round(Math.min(1, Math.max(0, value)) * 1000) / 1000;
}

/** Расчёт средних значений по уже декодированному буферу RGBA8 (например, readRenderTargetPixels). */
export function rgba8ToMean(rgba: ArrayLike<number>, width: number, height: number): PngMean {
  const pixels = width * height;
  if (!Number.isInteger(width) || !Number.isInteger(height) || width <= 0 || height <= 0 || pixels > PNG_LIMITS.pixels)
    throw new Error("Некорректный размер буфера RGBA8");
  if (rgba.length < pixels * 4) throw new Error("Буфер RGBA8 меньше заявленного размера");
  let rSum = 0,
    gSum = 0,
    bSum = 0;
  let rLin = 0,
    gLin = 0,
    bLin = 0;
  for (let i = 0; i < pixels * 4; i += 4) {
    const r = rgba[i] & 0xff;
    const g = rgba[i + 1] & 0xff;
    const b = rgba[i + 2] & 0xff;
    rSum += r;
    gSum += g;
    bSum += b;
    rLin += LINEAR8[r];
    gLin += LINEAR8[g];
    bLin += LINEAR8[b];
  }
  return {
    width,
    height,
    mean: [rSum / pixels / 255, gSum / pixels / 255, bSum / pixels / 255],
    linearMean: [rLin / pixels, gLin / pixels, bLin / pixels],
  };
}

export function pngMean(bytes: Uint8Array): PngMean {
  if (bytes.length < 33 || PNG_SIGNATURE.some((sig, idx) => bytes[idx] !== sig)) throw new Error("Не PNG");
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let pos = 8;
  let width = 0,
    height = 0,
    depth = 0,
    colorType = -1;
  const idatParts: Uint8Array[] = [];
  let idatLength = 0;
  let ended = false;

  while (pos + 12 <= bytes.length) {
    const length = view.getUint32(pos);
    const type = String.fromCharCode(bytes[pos + 4], bytes[pos + 5], bytes[pos + 6], bytes[pos + 7]);
    const start = pos + 8;
    if (start + length + 4 > bytes.length) throw new Error("PNG обрезан");
    const chunk = bytes.subarray(start, start + length);
    if (pos === 8 && type !== "IHDR") throw new Error("PNG без IHDR");
    if (type === "IHDR") {
      if (length < 13) throw new Error("Повреждённый IHDR");
      width = view.getUint32(start);
      height = view.getUint32(start + 4);
      depth = chunk[8];
      colorType = chunk[9];
      if (chunk[10] !== 0 || chunk[11] !== 0) throw new Error("PNG: неизвестное сжатие или фильтрация");
      if (chunk[12] !== 0) throw new Error("PNG с чересстрочной развёрткой не поддерживается");
      if (!COLOR_CHANNELS[colorType])
        throw new Error(colorType === 3 ? "PNG с палитрой не поддерживается" : "PNG: неизвестный тип цвета");
      if (depth !== 8 && depth !== 16) throw new Error(`PNG: глубина ${depth} бит не поддерживается`);
      if (!width || !height || width * height > PNG_LIMITS.pixels) throw new Error("PNG: недопустимый размер");
    } else if (type === "IDAT") {
      idatParts.push(chunk);
      idatLength += chunk.length;
    } else if (type === "IEND") {
      ended = true;
      break;
    }
    pos = start + length + 4;
  }

  if (!ended || !width) throw new Error("PNG обрезан");
  const channels = COLOR_CHANNELS[colorType];
  const bytesPerPixel = channels * (depth / 8);
  const stride = width * bytesPerPixel;
  const expected = height * (stride + 1);
  if (expected > PNG_LIMITS.inflated) throw new Error("PNG слишком большой для разбора");

  const packed = new Uint8Array(idatLength);
  let offset = 0;
  for (const part of idatParts) {
    packed.set(part, offset);
    offset += part.length;
  }
  let raw: Uint8Array;
  try {
    raw = unzlibSync(packed, { out: new Uint8Array(expected) });
  } catch {
    throw new Error("PNG: повреждённые сжатые данные");
  }
  if (raw.length !== expected) throw new Error("PNG: размер данных не совпадает с IHDR");

  const sum = [0, 0, 0];
  const lin = [0, 0, 0];
  let prev = new Uint8Array(stride);
  let row = new Uint8Array(stride);
  const step = depth / 8;

  for (let y = 0; y < height; y++) {
    const base = y * (stride + 1);
    const filter = raw[base];
    for (let x = 0; x < stride; x++) {
      const val = raw[base + 1 + x];
      const a = x >= bytesPerPixel ? row[x - bytesPerPixel] : 0;
      const b = prev[x];
      const c = x >= bytesPerPixel ? prev[x - bytesPerPixel] : 0;
      let out: number;
      if (filter === 0) out = val;
      else if (filter === 1) out = val + a;
      else if (filter === 2) out = val + b;
      else if (filter === 3) out = val + ((a + b) >> 1);
      else if (filter === 4) {
        const p = a + b - c;
        const pa = Math.abs(p - a),
          pb = Math.abs(p - b),
          pc = Math.abs(p - c);
        out = val + (pa <= pb && pa <= pc ? a : pb <= pc ? b : c);
      } else throw new Error("PNG: неизвестный фильтр строки");
      row[x] = out & 0xff;
    }
    for (let x = 0; x < width; x++) {
      const pixelOffset = x * bytesPerPixel;
      for (let channel = 0; channel < 3; channel++) {
        const idx = pixelOffset + (channels >= 3 ? channel : 0) * step;
        if (depth === 8) {
          const byte = row[idx];
          sum[channel] += byte;
          lin[channel] += LINEAR8[byte];
        } else {
          const norm = ((row[idx] << 8) | row[idx + 1]) / 65535;
          sum[channel] += norm * 255;
          lin[channel] += srgbToLinear(norm);
        }
      }
    }
    [prev, row] = [row, prev];
  }

  const totalPixels = width * height;
  return {
    width,
    height,
    mean: [sum[0] / totalPixels / 255, sum[1] / totalPixels / 255, sum[2] / totalPixels / 255],
    linearMean: [lin[0] / totalPixels, lin[1] / totalPixels, lin[2] / totalPixels],
  };
}

/** Безопасная попытка прочитать средние PNG: возвращает null для синтетических стабов в юнит-тестах. */
export function tryPngMean(bytes: Uint8Array): PngMean | null {
  if (bytes.length < 33 || PNG_SIGNATURE.some((sig, idx) => bytes[idx] !== sig)) return null;
  try {
    return pngMean(bytes);
  } catch {
    return null;
  }
}
