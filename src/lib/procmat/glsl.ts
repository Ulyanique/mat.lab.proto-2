/** Общая GLSL-библиотека: хэши, тайлящиеся шумы, паттерны. Всё периодично по UV (период = целое число). */

export const GLSL_COMMON = /* glsl */ `
uniform vec2 u_origin;
uniform float u_res;
uniform float u_time;   // секунды анимации (фиксируется в freeze-режиме; 0 у неанимированных графов)
#define PI 3.14159265359
#define TAU 6.28318530718

uvec3 pcg3d(uvec3 v){
  v = v * 1664525u + 1013904223u;
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
  v ^= v >> 16u;
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
  return v;
}
vec3 hash3(ivec2 p, int seed){
  uvec3 h = pcg3d(uvec3(uint(p.x), uint(p.y), uint(seed)));
  return vec3(h) * (1.0 / 4294967295.0);
}
float hash1(float x, int seed){
  uvec3 h = pcg3d(uvec3(floatBitsToUint(x), uint(seed), 7u));
  return float(h.x) * (1.0 / 4294967295.0);
}
ivec2 wrapc(ivec2 c, ivec2 per){
  return ivec2(mod(vec2(c), vec2(per)));
}

/* ---------- градиентный шум (Перлин), периодичный ---------- */
vec2 gradv(ivec2 c, ivec2 per, int seed){
  float a = hash3(wrapc(c, per), seed).x * TAU;
  return vec2(cos(a), sin(a));
}
float gnoise(vec2 p, ivec2 per, int seed){
  vec2 fl = floor(p);
  ivec2 i = ivec2(fl);
  vec2 f = p - fl;
  vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  float a = dot(gradv(i, per, seed), f);
  float b = dot(gradv(i + ivec2(1, 0), per, seed), f - vec2(1.0, 0.0));
  float c = dot(gradv(i + ivec2(0, 1), per, seed), f - vec2(0.0, 1.0));
  float d = dot(gradv(i + ivec2(1, 1), per, seed), f - vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y) * 1.4142;
}
float fbmNoise(vec2 uv, ivec2 base, int oct, float gain, int seed, int type, float contrast){
  float amp = 1.0, sum = 0.0, norm = 0.0;
  ivec2 per = base;
  for (int i = 0; i < 12; i++){
    if (i >= oct) break;
    if (i > 0 && float(max(per.x, per.y)) > u_res * 0.5) break;
    float n = gnoise(uv * vec2(per), per, seed + i * 101);
    float v;
    if (type == 1) { v = 1.0 - abs(n); v = v * v; }
    else if (type == 2) { v = abs(n) * 1.8; }
    else { v = n * 0.5 + 0.5; }
    sum += v * amp; norm += amp; amp *= gain; per *= 2;
  }
  float r = sum / max(norm, 1e-4);
  return (r - 0.5) * contrast + 0.5;
}

/* ---------- Вороной / клеточный шум ---------- */
struct Vor { float f1; float f2; float border; float id; };
Vor voronoi(vec2 uv, ivec2 per, float jit, int seed, int metric){
  vec2 p = uv * vec2(per);
  vec2 fl = floor(p);
  ivec2 ip = ivec2(fl);
  vec2 fp = p - fl;
  float f1 = 1e5, f2 = 1e5, id = 0.0;
  vec2 mr = vec2(0.0); ivec2 mg = ivec2(0);
  for (int j = -1; j <= 1; j++){
    for (int i = -1; i <= 1; i++){
      ivec2 g = ivec2(i, j);
      vec3 h = hash3(wrapc(ip + g, per), seed);
      vec2 o = 0.5 + (h.xy - 0.5) * jit;
      vec2 r = vec2(g) + o - fp;
      float d;
      if (metric == 1) d = abs(r.x) + abs(r.y);
      else if (metric == 2) d = max(abs(r.x), abs(r.y));
      else d = length(r);
      if (d < f1) { f2 = f1; f1 = d; mr = r; mg = g; id = h.z; }
      else if (d < f2) { f2 = d; }
    }
  }
  float bd = 1e5;
  for (int j = -2; j <= 2; j++){
    for (int i = -2; i <= 2; i++){
      ivec2 g = mg + ivec2(i, j);
      vec3 h = hash3(wrapc(ip + g, per), seed);
      vec2 o = 0.5 + (h.xy - 0.5) * jit;
      vec2 r = vec2(g) + o - fp;
      vec2 dd = r - mr;
      if (dot(dd, dd) > 1e-5) bd = min(bd, dot(0.5 * (mr + r), normalize(dd)));
    }
  }
  Vor v; v.f1 = f1; v.f2 = f2; v.border = bd; v.id = id;
  return v;
}

/* ---------- царапины: случайные отрезки в ячейках ---------- */
float scratchField(vec2 uv, int scale, float density, float len, float width, float ang, float spread, int seed){
  ivec2 per = ivec2(scale);
  vec2 p = uv * float(scale);
  vec2 fl = floor(p);
  ivec2 ip = ivec2(fl);
  vec2 fp = p - fl;
  float res = 0.0;
  for (int j = -1; j <= 1; j++){
    for (int i = -1; i <= 1; i++){
      ivec2 g = ivec2(i, j);
      ivec2 cc = wrapc(ip + g, per);
      vec3 h = hash3(cc, seed);
      if (h.z > density) continue;
      vec3 h2 = hash3(cc, seed + 977);
      vec2 c = vec2(g) + h.xy;
      float a = ang + (h2.x - 0.5) * spread * PI;
      vec2 dir = vec2(cos(a), sin(a));
      float L = len * (0.35 + 0.65 * h2.y);
      vec2 d = fp - c;
      float t = clamp(dot(d, dir), -L, L);
      float dist = length(d - dir * t);
      float w = width * (0.4 + 1.2 * h2.z);
      float fade = 1.0 - smoothstep(0.55, 1.0, abs(t) / max(L, 1e-4));
      float v = (1.0 - smoothstep(0.0, w, dist)) * fade;
      res = max(res, v * (0.35 + 0.65 * h2.z));
    }
  }
  return res;
}

/* ---------- пятна / купола ---------- */
void spotField(vec2 uv, ivec2 per, float density, float rmin, float rmax, float soft, int seed,
               out float mask, out float dome, out float id){
  vec2 p = uv * vec2(per);
  vec2 fl = floor(p);
  ivec2 ip = ivec2(fl);
  vec2 fp = p - fl;
  mask = 0.0; dome = 0.0; id = 0.0;
  for (int j = -1; j <= 1; j++){
    for (int i = -1; i <= 1; i++){
      ivec2 g = ivec2(i, j);
      ivec2 cc = wrapc(ip + g, per);
      vec3 h = hash3(cc, seed);
      if (h.z > density) continue;
      vec3 h2 = hash3(cc, seed + 313);
      float r = max(mix(rmin, rmax, h2.x * h2.x), 1e-3);
      vec2 c = vec2(g) + h.xy;
      float d = length(fp - c);
      float m = 1.0 - smoothstep(r * (1.0 - soft), r, d);
      float dm = sqrt(max(0.0, 1.0 - (d * d) / (r * r)));
      if (m > mask) { mask = m; id = h2.y; }
      dome = max(dome, dm);
    }
  }
}

/* ---------- кирпичная кладка / плитка ---------- */
void brickPattern(vec2 uv, int cols, int rows, float offs, float mortar, float bevel, int seed,
                  out float mask, out float height, out float id, out vec2 local){
  int r2 = (offs > 0.0) ? 2 * ((rows + 1) / 2) : rows;
  vec2 p = vec2(uv.x * float(cols), uv.y * float(r2));
  float row = floor(p.y);
  p.x += mod(row, 2.0) * offs;
  float col = floor(p.x);
  vec2 f = vec2(p.x - col, p.y - row);
  local = f;
  vec2 q = vec2(min(f.x, 1.0 - f.x) / float(cols), min(f.y, 1.0 - f.y) / float(r2));
  float d = min(q.x, q.y);
  float aa = 1.0 / u_res;
  mask = smoothstep(mortar * 0.5 - aa, mortar * 0.5 + aa, d);
  float k = clamp((d - mortar * 0.5) / max(bevel, 1e-5), 0.0, 1.0);
  height = sqrt(max(0.0, 1.0 - (1.0 - k) * (1.0 - k)));
  id = hash3(ivec2(int(mod(col, float(cols))), int(mod(row, float(r2)))), seed).x;
}

/* ---------- тканое полотно (полотняное / саржа) ---------- */
void weavePattern(vec2 uv, int count, int twill, float rnd, int seed,
                  out float height, out float warpTop, out float tint, out float along){
  int n = max(4, (count / 4) * 4);
  vec2 p = uv * float(n);
  vec2 c = floor(p);
  vec2 f = p - c;
  float s = c.x + c.y;
  float top = (twill == 1) ? step(mod(s, 4.0), 1.5) : step(mod(s, 2.0), 0.5);
  float cw = pow(max(sin(PI * f.x), 0.0), rnd);
  float cf = pow(max(sin(PI * f.y), 0.0), rnd);
  float bw = sin(PI * f.y);
  float bf = sin(PI * f.x);
  float hw = cw * ((top > 0.5) ? mix(0.8, 1.0, bw) : 0.45 * mix(1.0, 0.7, bw));
  float hf = cf * ((top > 0.5) ? 0.45 * mix(1.0, 0.7, bf) : mix(0.8, 1.0, bf));
  height = max(hw, hf);
  bool isWarp = hw > hf;
  warpTop = isWarp ? 1.0 : 0.0;
  along = isWarp ? f.y : f.x;
  float idx = isWarp ? mod(c.x, float(n)) : mod(c.y, float(n)) + 1000.0;
  tint = hash3(ivec2(int(idx), 3), seed).x;
}

/* ---------- годичные кольца древесины (период по X — целое число колец) ---------- */
void woodPattern(vec2 uv, int rings, float warp, float bow, float shape, int seed, out float prof, out float rid){
  float n1 = gnoise(uv * vec2(2.0, 3.0), ivec2(2, 3), seed);
  float n2 = gnoise(uv * vec2(5.0, 12.0), ivec2(5, 12), seed + 13);
  float n3 = gnoise(uv * vec2(9.0, 40.0), ivec2(9, 40), seed + 29);
  float arch = 0.5 - 0.5 * cos(TAU * uv.y + n1 * 1.5);
  float amp = 0.5 + 0.5 * sin(TAU * uv.x + float(seed));
  float d = uv.x * float(rings) + warp * (n1 + 0.16 * n2 + 0.035 * n3) + bow * arch * (0.3 + 0.7 * amp);
  float t = fract(d);
  prof = pow(t, shape) * (1.0 - smoothstep(0.88, 1.0, t));
  rid = hash3(ivec2(int(mod(floor(d), float(rings))), 7), seed).x;
}

/* ---------- цвет ---------- */
vec3 rgb2hsv(vec3 c){
  vec4 K = vec4(0.0, -1.0 / 3.0, 2.0 / 3.0, -1.0);
  vec4 p = mix(vec4(c.bg, K.wz), vec4(c.gb, K.xy), step(c.b, c.g));
  vec4 q = mix(vec4(p.xyw, c.r), vec4(c.r, p.yzx), step(p.x, c.r));
  float d = q.x - min(q.w, q.y);
  float e = 1e-10;
  return vec3(abs(q.z + (q.w - q.y) / (6.0 * d + e)), d / (q.x + e), q.x);
}
vec3 hsv2rgb(vec3 c){
  vec4 K = vec4(1.0, 2.0 / 3.0, 1.0 / 3.0, 3.0);
  vec3 p = abs(fract(c.xxx + K.xyz) * 6.0 - K.www);
  return c.z * mix(K.xxx, clamp(p - K.xxx, 0.0, 1.0), c.y);
}
vec3 blendMode(vec3 a, vec3 b, int mode){
  if (mode == 1) return a + b;
  if (mode == 2) return a - b;
  if (mode == 3) return a * b;
  if (mode == 4) return 1.0 - (1.0 - a) * (1.0 - b);
  if (mode == 5) return mix(2.0 * a * b, 1.0 - 2.0 * (1.0 - a) * (1.0 - b), step(0.5, a));
  if (mode == 6) {
    vec3 d = mix(((16.0 * a - 12.0) * a + 4.0) * a, sqrt(a), step(0.25, a));
    return mix(a - (1.0 - 2.0 * b) * a * (1.0 - a), a + (2.0 * b - 1.0) * (d - a), step(0.5, b));
  }
  if (mode == 7) return abs(a - b);
  if (mode == 8) return min(a, b);
  if (mode == 9) return max(a, b);
  return b;
}
vec3 rampEval(vec4 s[8], int n, float t, int mode){
  if (n <= 0) return vec3(t);
  if (t <= s[0].x) return s[0].yzw;
  for (int i = 1; i < 8; i++){
    if (i >= n) break;
    if (t <= s[i].x){
      float a = s[i - 1].x; float b = s[i].x;
      float k = (t - a) / max(b - a, 1e-5);
      if (mode == 1) return s[i - 1].yzw;
      if (mode == 2) k = k * k * (3.0 - 2.0 * k);
      return mix(s[i - 1].yzw, s[i].yzw, k);
    }
  }
  return s[n - 1].yzw;
}
float luma(vec3 c){ return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
vec2 warpNoise(vec2 uv, ivec2 per, float amt, int oct, int seed){
  float x = fbmNoise(uv, per, oct, 0.5, seed, 0, 1.6) - 0.5;
  float y = fbmNoise(uv, per, oct, 0.5, seed + 57, 0, 1.6) - 0.5;
  return uv + vec2(x, y) * 2.0 * amt;
}
`;

export const VERT_QUAD = /* glsl */ `
void main(){ gl_Position = vec4(position.xy, 0.0, 1.0); }
`;

/** Второй проход: нормали из высоты (Собель), копия высоты и покрытия */
export const FRAG_POST = /* glsl */ `
uniform sampler2D tA1;
uniform sampler2D tA3;
uniform vec2 u_size;
uniform float u_full;
uniform float u_hs;
uniform int u_wrap;
layout(location = 0) out highp vec4 oN;
layout(location = 1) out highp vec4 oH;
layout(location = 2) out highp vec4 oC;
float H(ivec2 p){
  ivec2 s = ivec2(u_size);
  if (u_wrap == 1) p = ivec2(mod(vec2(p), vec2(s)));
  else p = clamp(p, ivec2(0), s - 1);
  return texelFetch(tA1, p, 0).a;
}
void main(){
  ivec2 p = ivec2(gl_FragCoord.xy);
  float tl = H(p + ivec2(-1, 1)),  t = H(p + ivec2(0, 1)),  tr = H(p + ivec2(1, 1));
  float l  = H(p + ivec2(-1, 0)),  c = H(p),                r  = H(p + ivec2(1, 0));
  float bl = H(p + ivec2(-1, -1)), b = H(p + ivec2(0, -1)), br = H(p + ivec2(1, -1));
  float dx = ((tr + 2.0 * r + br) - (tl + 2.0 * l + bl)) / 8.0;
  float dy = ((tl + 2.0 * t + tr) - (bl + 2.0 * b + br)) / 8.0;
  vec3 n = normalize(vec3(-dx * u_full * u_hs, -dy * u_full * u_hs, 1.0));
  oN = vec4(n * 0.5 + 0.5, 1.0);
  oH = vec4(c, c, c, 1.0);
  vec4 cc = texelFetch(tA3, p, 0);
  oC = vec4(cc.b, cc.a, 0.0, 1.0);
}
`;

/** Кодирование каналов в 8-бит для экспорта PNG */
export const FRAG_ENCODE = /* glsl */ `
uniform sampler2D tA0;
uniform sampler2D tA1;
uniform sampler2D tA2;
uniform sampler2D tA3;
uniform sampler2D tN;
uniform int u_mode;
uniform float u_emit;
layout(location = 0) out highp vec4 oC;
vec3 oetf(vec3 c){
  c = clamp(c, 0.0, 1.0);
  return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
}
void main(){
  ivec2 p = ivec2(gl_FragCoord.xy);
  vec4 a0 = texelFetch(tA0, p, 0);
  vec4 a1 = texelFetch(tA1, p, 0);
  vec4 a2 = texelFetch(tA2, p, 0);
  vec4 a3 = texelFetch(tA3, p, 0);
  vec3 r = vec3(0.0);
  if (u_mode == 0) r = oetf(a0.rgb);
  else if (u_mode == 1) r = texelFetch(tN, p, 0).rgb;
  else if (u_mode == 2) r = vec3(a1.g);
  else if (u_mode == 3) r = vec3(a1.b);
  else if (u_mode == 4) r = vec3(a1.r);
  else if (u_mode == 5) r = vec3(a1.a);
  else if (u_mode == 6) r = oetf(a2.rgb * u_emit);
  else if (u_mode == 7) r = vec3(a1.r, a1.g, a1.b);
  else if (u_mode == 8) r = vec3(a0.a);
  else if (u_mode == 9) r = vec3(a3.r);
  else if (u_mode == 10) r = vec3(a3.g);
  else if (u_mode == 11) r = vec3(a3.b);
  oC = vec4(clamp(r, 0.0, 1.0), 1.0);
}
`;

/** Отображение канала на плоскости (режим просмотра карт) */
export const FRAG_VIEW = /* glsl */ `
uniform sampler2D tex;
uniform int u_mode;   // 0 rgb(линейный->sRGB), 1 rgb как есть, 2 r, 3 g, 4 b, 5 a
uniform float u_gain;
uniform float u_tile;
varying vec2 vUv;
vec3 oetf(vec3 c){
  c = clamp(c, 0.0, 1.0);
  return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
}
void main(){
  vec4 t = texture2D(tex, vUv * u_tile);
  vec3 c;
  if (u_mode == 0) c = oetf(t.rgb * u_gain);
  else if (u_mode == 1) c = t.rgb;
  else if (u_mode == 2) c = vec3(t.r);
  else if (u_mode == 3) c = vec3(t.g);
  else if (u_mode == 4) c = vec3(t.b);
  else c = vec3(t.a);
  if (u_mode >= 2) c = oetf(c * 0.0 + pow(clamp(c, 0.0, 1.0), vec3(2.2)));
  gl_FragColor = vec4(c, 1.0);
}
`;

export const VERT_VIEW = /* glsl */ `
varying vec2 vUv;
void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
`;
