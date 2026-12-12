import { GLSL_COMMON } from "./glsl";
import { getDef, NODE_DEFS, RAMP_MAX } from "./nodes";
import type { CodeCtx, MaterialGraph, NodeData, ParamKind, ParamValue, SocketDef, SocketType } from "./types";

export interface UniformBinding {
  name: string;
  nodeId: string;
  key: string;
  kind: ParamKind;
  options?: string[];
  fallback: ParamValue;
}

export interface CompiledProgram {
  fragment: string;
  bindings: UniformBinding[];
  signature: string;
}

const GL_TYPE: Record<SocketType, string> = { f: "float", c: "vec3", v: "vec2" };

/** Подпись топологии: пока она не меняется, шейдер перекомпилировать не нужно */
export function graphSignature(graph: MaterialGraph): string {
  return JSON.stringify(graph.nodes.map((n) => [n.id, n.type, n.in ?? {}]));
}

/** Граф анимированный (содержит узлы, зависящие от времени)? */
export function graphUsesTime(graph: MaterialGraph): boolean {
  return graph.nodes.some((n) => n.type === "input.time");
}

export function parseLink(link: string): [string, string | undefined] {
  const i = link.indexOf(".");
  return i < 0 ? [link, undefined] : [link.slice(0, i), link.slice(i + 1)];
}

function convert(expr: string, from: SocketType, to: SocketType): string {
  if (from === to) return expr;
  if (from === "f" && to === "c") return `vec3(${expr})`;
  if (from === "f" && to === "v") return `vec2(${expr})`;
  if (from === "c" && to === "f") return `luma(${expr})`;
  if (from === "c" && to === "v") return `(${expr}).xy`;
  if (from === "v" && to === "f") return `(${expr}).x`;
  return `vec3(${expr}, 0.0)`; // v -> c
}

/** Проверка графа: возвращает список проблем (пустой — граф корректен) */
export function validateGraph(graph: MaterialGraph): string[] {
  const errs: string[] = [];
  if (!graph || graph.schema !== "procmat/1")
    errs.push(`Неверная схема: ${String((graph as MaterialGraph | null)?.schema)} (нужна "procmat/1")`);
  if (!graph || !Array.isArray(graph.nodes)) return [...errs, "Нет массива nodes"];
  if (graph.nodes.length > 500) errs.push(`Слишком много узлов: ${graph.nodes.length} (лимит 500)`);
  const ids = new Set<string>();
  let outputs = 0;
  for (const n of graph.nodes) {
    if (!n || typeof n.id !== "string" || !n.id) {
      errs.push("Узел без id");
      continue;
    }
    if (ids.has(n.id)) errs.push(`Дубликат id: ${n.id}`);
    ids.add(n.id);
    if (n.id.includes(".")) errs.push(`id не должен содержать точку: ${n.id}`);
    if (!NODE_DEFS[n.type]) {
      errs.push(`Неизвестный тип узла "${n.type}" (${n.id})`);
      continue;
    }
    if (n.type === "output") outputs++;
  }
  if (outputs !== 1) errs.push(`Нужен ровно один узел output (найдено ${outputs})`);
  const byId = new Map(graph.nodes.map((n) => [n.id, n]));
  for (const n of graph.nodes) {
    const def = NODE_DEFS[n.type];
    if (!def) continue;
    for (const [inp, link] of Object.entries(n.in ?? {})) {
      if (!def.inputs.find((s) => s.name === inp)) errs.push(`${n.id}: нет входа "${inp}" у ${n.type}`);
      if (typeof link !== "string" || !link) {
        errs.push(`${n.id}.${inp}: пустая связь`);
        continue;
      }
      const [sid, so] = parseLink(link);
      if (sid === n.id) errs.push(`${n.id}.${inp}: связь на самого себя`);
      const src = byId.get(sid);
      if (!src) {
        errs.push(`${n.id}.${inp}: источник "${sid}" не найден`);
        continue;
      }
      const sdef = NODE_DEFS[src.type];
      if (sdef && so && !sdef.outputs.find((o) => o.name === so))
        errs.push(`${n.id}.${inp}: у ${src.type} нет выхода "${so}"`);
      if (sdef && !so && sdef.outputs.length === 0) errs.push(`${n.id}.${inp}: у ${src.type} нет выходов`);
    }
    for (const [k, v] of Object.entries(n.params ?? {})) {
      const pdef = def.params.find((p) => p.key === k);
      const sdef = def.inputs.find((s) => s.name === k);
      if (!pdef && !sdef) {
        errs.push(`${n.id}: неизвестный параметр "${k}" у ${n.type}`);
        continue;
      }
      const kind = pdef?.kind ?? (sdef?.type === "c" ? "color" : "float");
      const min = pdef?.min ?? sdef?.min;
      const max = pdef?.max ?? sdef?.max;
      if (kind === "float" || kind === "int") {
        if (typeof v !== "number" || !Number.isFinite(v))
          errs.push(`${n.id}.${k}: ожидается число, получено ${JSON.stringify(v)}`);
        else if (min !== undefined && v < min - 1e-9) errs.push(`${n.id}.${k}: ${v} < минимума ${min}`);
        else if (max !== undefined && v > max + 1e-9) errs.push(`${n.id}.${k}: ${v} > максимума ${max}`);
      } else if (kind === "bool") {
        if (typeof v !== "boolean") errs.push(`${n.id}.${k}: ожидается boolean`);
      } else if (kind === "enum") {
        if (typeof v !== "string" || !(pdef?.options ?? []).includes(v))
          errs.push(`${n.id}.${k}: неверное значение enum ${JSON.stringify(v)}`);
      } else if (kind === "color") {
        if (typeof v !== "string" || !/^#[0-9a-fA-F]{6}$/.test(v))
          errs.push(`${n.id}.${k}: ожидается hex-цвет #rrggbb, получено ${JSON.stringify(v)}`);
      } else if (kind === "ramp") {
        if (!Array.isArray(v) || v.length < 2 || v.length > 8)
          errs.push(`${n.id}.${k}: рамп должен содержать 2..8 стопов`);
        else
          for (const s of v) {
            if (
              typeof s?.p !== "number" ||
              s.p < 0 ||
              s.p > 1 ||
              typeof s?.c !== "string" ||
              !/^#[0-9a-fA-F]{6}$/.test(s.c)
            )
              errs.push(`${n.id}.${k}: неверный стоп рампа ${JSON.stringify(s)}`);
          }
      }
    }
  }
  // Циклы: DFS с раскраской (0 — не посещён, 1 — в стеке, 2 — готов)
  const color = new Map<string, number>();
  const stack: string[] = [];
  let cycleFound = false;
  const dfs = (id: string) => {
    if (cycleFound) return;
    color.set(id, 1);
    stack.push(id);
    for (const link of Object.values(byId.get(id)?.in ?? {})) {
      if (typeof link !== "string") continue;
      const sid = parseLink(link)[0];
      if (!byId.has(sid)) continue;
      const c = color.get(sid) ?? 0;
      if (c === 1) {
        const at = stack.indexOf(sid);
        errs.push(`Цикл в графе: ${[...stack.slice(at), sid].join(" → ")}`);
        cycleFound = true;
        return;
      }
      if (c === 0) dfs(sid);
      if (cycleFound) return;
    }
    stack.pop();
    color.set(id, 2);
  };
  for (const n of graph.nodes) if ((color.get(n.id) ?? 0) === 0) dfs(n.id);
  return errs;
}

export function compileGraph(graph: MaterialGraph): CompiledProgram {
  const entries = new Map<string, { n: NodeData; idx: number }>();
  graph.nodes.forEach((n, i) => entries.set(n.id, { n, idx: i }));
  const outEntry = [...entries.values()].find((e) => e.n.type === "output");
  if (!outEntry) throw new Error("В графе нет узла output");

  const bindings: UniformBinding[] = [];
  const decls: string[] = [];
  const declared = new Set<string>();
  const body: string[] = [];
  const memo = new Map<string, Record<string, { v: string; t: SocketType }>>();
  const visiting = new Set<string>();
  const ctxIds = new Map<string, number>([["uv", 0]]);
  const uname = (idx: number, key: string) => `u${idx}_${key}`;

  const addUniform = (
    idx: number,
    nodeId: string,
    key: string,
    kind: ParamKind,
    options: string[] | undefined,
    fallback: ParamValue,
  ) => {
    const name = uname(idx, key);
    if (kind === "float") decls.push(`uniform float ${name};`);
    else if (kind === "color") decls.push(`uniform vec3 ${name};`);
    else if (kind === "ramp") decls.push(`uniform vec4 ${name}[${RAMP_MAX}];`, `uniform int ${name}_n;`);
    else decls.push(`uniform int ${name};`);
    bindings.push({ name, nodeId, key, kind, options, fallback });
  };

  const declareNode = (e: { n: NodeData; idx: number }) => {
    if (declared.has(e.n.id)) return;
    declared.add(e.n.id);
    const def = getDef(e.n.type);
    if (e.n.type !== "output")
      for (const p of def.params) addUniform(e.idx, e.n.id, p.key, p.kind, p.options, p.default);
    for (const s of def.inputs) {
      if (s.type === "v") continue;
      addUniform(
        e.idx,
        e.n.id,
        s.name,
        s.type === "c" ? "color" : "float",
        undefined,
        s.default ?? (s.type === "c" ? "#808080" : 0),
      );
    }
  };

  const resolveInput = (e: { n: NodeData; idx: number }, s: SocketDef, ctx: string): string => {
    const link = e.n.in?.[s.name];
    if (link) {
      const [sid, so] = parseLink(link);
      const src = entries.get(sid);
      if (src) {
        const outs = emit(sid, ctx);
        const srcDef = getDef(src.n.type);
        const oname = so ?? srcDef.outputs[0]?.name;
        const o = outs[oname];
        if (!o) throw new Error(`${e.n.id}.${s.name}: нет выхода ${oname} у ${sid}`);
        return convert(o.v, o.t, s.type);
      }
    }
    if (s.type === "v") return ctx;
    return uname(e.idx, s.name);
  };

  function emit(id: string, ctx: string): Record<string, { v: string; t: SocketType }> {
    const key = `${id}|${ctx}`;
    const hit = memo.get(key);
    if (hit) return hit;
    const e = entries.get(id);
    if (!e) throw new Error(`Узел ${id} не найден`);
    if (visiting.has(key)) throw new Error("Цикл в графе");
    visiting.add(key);
    const def = getDef(e.n.type);
    declareNode(e);
    let ci = ctxIds.get(ctx);
    if (ci === undefined) {
      ci = ctxIds.size;
      ctxIds.set(ctx, ci);
    }
    const base = `n${e.idx}c${ci}`;
    const outs: Record<string, { v: string; t: SocketType }> = {};
    for (const o of def.outputs) {
      outs[o.name] = { v: `${base}_${o.name}`, t: o.type };
      body.push(`${GL_TYPE[o.type]} ${base}_${o.name};`);
    }
    const inExpr: Record<string, string> = {};
    for (const s of def.inputs) {
      if (def.taps && def.taps.input === s.name) continue;
      inExpr[s.name] = resolveInput(e, s, ctx);
    }
    const tapVars: string[] = [];
    if (def.taps) {
      const s = def.inputs.find((x) => x.name === def.taps!.input)!;
      const link = e.n.in?.[s.name];
      def.taps.offsets.forEach(([dx, dy], k) => {
        let expr: string;
        const src = link ? entries.get(parseLink(link)[0]) : undefined;
        if (link && src) {
          const uvName = `${base}_tuv${k}`;
          ctxIds.set(uvName, ctxIds.size);
          body.push(
            `vec2 ${uvName} = ${ctx} + vec2(${dx.toFixed(4)}, ${dy.toFixed(4)}) * (${uname(e.idx, def.taps!.radius)} / 1024.0);`,
          );
          const [sid, so] = parseLink(link);
          const outs2 = emit(sid, uvName);
          const o = outs2[so ?? getDef(src.n.type).outputs[0].name];
          expr = convert(o.v, o.t, "f");
        } else {
          expr = uname(e.idx, s.name);
        }
        const tv = `${base}_t${k}`;
        body.push(`float ${tv} = ${expr};`);
        tapVars.push(tv);
      });
    }
    const ctxObj: CodeCtx = {
      i: (n) => inExpr[n],
      p: (n) => uname(e.idx, n),
      o: (n) => outs[n].v,
      t: (k) => tapVars[k],
    };
    let code: string;
    if (typeof def.code === "function") code = def.code(ctxObj);
    else {
      code = (def.code ?? "")
        .replace(/\$\$(\w+)/g, (_m, n) => {
          if (!outs[n]) throw new Error(`${def.type}: нет выхода $$${n}`);
          return outs[n].v;
        })
        .replace(/\$(\w+)/g, (_m, n) => {
          if (inExpr[n] === undefined) throw new Error(`${def.type}: нет входа $${n}`);
          return inExpr[n];
        })
        .replace(/@(\w+)/g, (_m, n) => uname(e.idx, n));
    }
    body.push(code);
    visiting.delete(key);
    memo.set(key, outs);
    return outs;
  }

  /* ---- выходной узел ---- */
  declareNode(outEntry);
  const outDef = getDef("output");
  const get = (name: string) =>
    resolveInput(
      outEntry,
      outDef.inputs.find((s) => s.name === name)!,
      "uv",
    );
  const main = [
    `  vec3 oBase = clamp(${get("baseColor")}, 0.0, 1.0);`,
    `  float oOpacity = clamp(${get("opacity")}, 0.0, 1.0);`,
    `  float oAo = clamp(${get("ao")}, 0.0, 1.0);`,
    `  float oRough = clamp(${get("roughness")}, 0.0, 1.0);`,
    `  float oMetal = clamp(${get("metalness")}, 0.0, 1.0);`,
    `  float oHeight = clamp(${get("height")}, 0.0, 1.0);`,
    `  vec3 oEmit = max(${get("emission")}, 0.0);`,
    `  float oTrans = clamp(${get("transmission")}, 0.0, 1.0);`,
    `  float oThick = max(${get("thickness")}, 0.0);`,
    `  float oCoat = clamp(${get("clearcoat")}, 0.0, 1.0);`,
    `  float oCoatR = clamp(${get("clearcoatRoughness")}, 0.0, 1.0);`,
    `  o0 = vec4(oBase, oOpacity);`,
    `  o1 = vec4(oAo, oRough, oMetal, oHeight);`,
    `  o2 = vec4(oEmit, 1.0);`,
    `  o3 = vec4(oTrans, oThick, oCoat, oCoatR);`,
  ];

  const fragment = [
    GLSL_COMMON,
    decls.join("\n"),
    "layout(location = 0) out highp vec4 o0;",
    "layout(location = 1) out highp vec4 o1;",
    "layout(location = 2) out highp vec4 o2;",
    "layout(location = 3) out highp vec4 o3;",
    "void main(){",
    "  vec2 uv = (u_origin + gl_FragCoord.xy) / u_res;",
    body.map((l) => "  " + l).join("\n"),
    main.join("\n"),
    "}",
  ].join("\n");

  return { fragment, bindings, signature: graphSignature(graph) };
}
