import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLanguage, useT } from "@/i18n";
import { parseLink } from "@/lib/procmat/compiler";
import { HEAD_H, NODE_W, PAD, ROW_H, nodeHeight, wouldCycle } from "@/lib/procmat/graph";
import { defaultValue, NODE_DEFS, NODE_LIST, CATEGORIES } from "@/lib/procmat/nodes";
import type { MaterialGraph, SocketType } from "@/lib/procmat/types";
import { useStore } from "@/studio/store";

const CAT_COLOR: Record<string, string> = {
  Вход: "var(--cat-input)",
  Координаты: "var(--cat-coord)",
  Шум: "var(--cat-noise)",
  Паттерн: "var(--cat-pattern)",
  Математика: "var(--cat-math)",
  Цвет: "var(--cat-color)",
  Фильтр: "var(--cat-filter)",
  Выход: "var(--cat-output)",
};
const TYPE_COLOR: Record<SocketType, string> = {
  f: "var(--sock-f)",
  c: "var(--sock-c)",
  v: "var(--sock-v)",
};
const portY = (i: number) => HEAD_H + PAD + i * ROW_H + ROW_H / 2;
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

interface Temp {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  type: SocketType;
}
const wirePath = (x1: number, y1: number, x2: number, y2: number) => {
  const d = Math.max(40, Math.abs(x2 - x1) * 0.5);
  return `M ${x1} ${y1} C ${x1 + d} ${y1}, ${x2 - d} ${y2}, ${x2} ${y2}`;
};

export function NodeEditor() {
  const t = useT();
  const language = useLanguage((s) => s.language);
  const graph = useStore((s) => s.graph);
  const selected = useStore((s) => s.selected);
  const channel = useStore((s) => s.view.channel);
  const open = useStore((s) => s.graphOpen);
  const wrapRef = useRef<HTMLDivElement>(null);
  const [v, setV] = useState({ x: 30, y: 30, k: 1 });
  const vRef = useRef(v);
  vRef.current = v;
  const gRef = useRef(graph);
  gRef.current = graph;
  const [temp, setTemp] = useState<Temp | null>(null);
  const [menu, setMenu] = useState<{ sx: number; sy: number; gx: number; gy: number } | null>(null);
  const [filter, setFilter] = useState("");
  const [pending, setPending] = useState<{
    kind: "in" | "out";
    node: string;
    sock: string;
    graph: MaterialGraph;
  } | null>(null);
  const [announcement, setAnnouncement] = useState("");
  const addButtonRef = useRef<HTMLButtonElement>(null);

  const focusNode = (id: string) =>
    requestAnimationFrame(() => {
      const button = [...(wrapRef.current?.querySelectorAll<HTMLButtonElement>("[data-node-head]") ?? [])].find(
        (el) => el.dataset.nodeHead === id,
      );
      button?.focus();
    });
  const closeMenu = () => {
    setMenu(null);
    requestAnimationFrame(() => addButtonRef.current?.focus());
  };
  const addFromMenu = (type: string) => {
    if (!menu) return;
    const id = useStore.getState().addNode(type, [menu.gx, menu.gy]);
    setMenu(null);
    setAnnouncement(
      language === "en"
        ? `Added node ${t(NODE_DEFS[type].label)}, ${id}`
        : `Добавлен узел ${NODE_DEFS[type].label}, ${id}`,
    );
    focusNode(id);
  };
  const revealFocused = (el: HTMLElement) => {
    const bounds = wrapRef.current?.getBoundingClientRect();
    if (!bounds) return;
    const r = el.getBoundingClientRect();
    const dx =
      r.left < bounds.left + 12
        ? bounds.left + 12 - r.left
        : r.right > bounds.right - 12
          ? bounds.right - 12 - r.right
          : 0;
    const dy =
      r.top < bounds.top + 12
        ? bounds.top + 12 - r.top
        : r.bottom > bounds.bottom - 12
          ? bounds.bottom - 12 - r.bottom
          : 0;
    if (dx || dy) setV((cur) => ({ ...cur, x: cur.x + dx, y: cur.y + dy }));
  };
  const activatePort = (kind: "in" | "out", node: string, sock: string) => {
    const graph = useStore.getState().graph;
    if (pending && pending.graph !== graph) {
      setPending(null);
      setAnnouncement(t("Граф изменился. Создание связи отменено; выберите порт заново."));
      return;
    }
    const p = { kind, node, sock, graph };
    if (!pending || pending.kind === kind) {
      setPending(p);
      setAnnouncement(
        language === "en"
          ? `Selected ${kind === "out" ? "output" : "input"} ${node}.${sock}. Choose an ${kind === "out" ? "input" : "output"} and press Enter. Escape cancels.`
          : `Выбран ${kind === "out" ? "выход" : "вход"} ${node}.${sock}. Выберите ${kind === "out" ? "вход" : "выход"}, затем Enter. Escape отменяет.`,
      );
      return;
    }
    const from = kind === "out" ? p : pending;
    const to = kind === "in" ? p : pending;
    const state = useStore.getState();
    if (wouldCycle(state.graph, from.node, to.node)) {
      setAnnouncement(t("Связь невозможна: возникнет цикл. Выберите другой порт или нажмите Escape."));
      return;
    }
    state.connect(from.node, from.sock, to.node, to.sock);
    setPending(null);
    setAnnouncement(
      `${language === "en" ? "Connected" : "Соединены"} ${from.node}.${from.sock} → ${to.node}.${to.sock}`,
    );
  };

  const toGraph = (cx: number, cy: number): [number, number] => {
    const r = wrapRef.current!.getBoundingClientRect();
    return [(cx - r.left - vRef.current.x) / vRef.current.k, (cy - r.top - vRef.current.y) / vRef.current.k];
  };

  const fit = useCallback(() => {
    const el = wrapRef.current;
    if (!el) return;
    const { width, height } = el.getBoundingClientRect();
    if (width < 40 || height < 40) return;
    let x0 = Infinity,
      y0 = Infinity,
      x1 = -Infinity,
      y1 = -Infinity;
    for (const n of gRef.current.nodes) {
      const p = n.pos ?? [0, 0];
      x0 = Math.min(x0, p[0]);
      y0 = Math.min(y0, p[1]);
      x1 = Math.max(x1, p[0] + NODE_W);
      y1 = Math.max(y1, p[1] + nodeHeight(n.type));
    }
    const bw = x1 - x0,
      bh = y1 - y0;
    const k = clamp(Math.min((width - 40) / bw, (height - 40) / bh), 0.5, 1);
    setV({
      k,
      x: bw * k <= width - 20 ? (width - bw * k) / 2 - x0 * k : 20 - x0 * k,
      y: bh * k <= height - 20 ? (height - bh * k) / 2 - y0 * k : 16 - y0 * k,
    });
  }, []);

  useEffect(() => {
    const t = setTimeout(fit, 60);
    return () => clearTimeout(t);
  }, [graph.id, open, fit]);

  const zoom = (factor: number) => {
    const el = wrapRef.current;
    if (!el) return;
    const { width, height } = el.getBoundingClientRect();
    setV((cur) => {
      const k = clamp(cur.k * factor, 0.2, 2);
      return {
        k,
        x: width / 2 - ((width / 2 - cur.x) / cur.k) * k,
        y: height / 2 - ((height / 2 - cur.y) / cur.k) * k,
      };
    });
  };

  // зум колесом (нужен non-passive listener)
  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const r = el.getBoundingClientRect();
      const cur = vRef.current;
      const k = clamp(cur.k * Math.exp(-e.deltaY * 0.0015), 0.2, 2);
      const mx = e.clientX - r.left,
        my = e.clientY - r.top;
      setV({ k, x: mx - ((mx - cur.x) / cur.k) * k, y: my - ((my - cur.y) / cur.k) * k });
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [open]);

  const track = (move: (e: PointerEvent) => void, up?: (e: PointerEvent) => void) => {
    const end = (e: PointerEvent) => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", end);
      up?.(e);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", end);
  };

  const startLink = (portEl: HTMLElement, e: React.PointerEvent) => {
    const S = useStore.getState();
    const kind = portEl.dataset.port as "in" | "out";
    const nodeId = portEl.dataset.node!;
    const sock = portEl.dataset.sock!;
    let from: { node: string; out: string } | null = null;
    let toIn: { node: string; sock: string } | null = null;
    // Отсоединяем только при успешном дропе: отмена перетаскивания не должна терять связь.
    let draggedFrom: { node: string; sock: string } | null = null;
    if (kind === "out") from = { node: nodeId, out: sock };
    else {
      const link = S.graph.nodes.find((n) => n.id === nodeId)?.in?.[sock];
      const src = link ? S.graph.nodes.find((n) => n.id === parseLink(link)[0]) : undefined;
      if (link && src) {
        from = { node: src.id, out: parseLink(link)[1] ?? NODE_DEFS[src.type].outputs[0].name };
        draggedFrom = { node: nodeId, sock };
      } else toIn = { node: nodeId, sock };
    }
    const update = (cx: number, cy: number) => {
      const [gx, gy] = toGraph(cx, cy);
      const gg = useStore.getState().graph;
      if (from) {
        const n = gg.nodes.find((x) => x.id === from!.node)!;
        const d = NODE_DEFS[n.type];
        const oi = Math.max(
          0,
          d.outputs.findIndex((o) => o.name === from!.out),
        );
        const p = n.pos ?? [0, 0];
        setTemp({ x1: p[0] + NODE_W, y1: p[1] + portY(oi), x2: gx, y2: gy, type: d.outputs[oi].type });
      } else if (toIn) {
        const n = gg.nodes.find((x) => x.id === toIn!.node)!;
        const d = NODE_DEFS[n.type];
        const ii = Math.max(
          0,
          d.inputs.findIndex((o) => o.name === toIn!.sock),
        );
        const p = n.pos ?? [0, 0];
        setTemp({ x1: gx, y1: gy, x2: p[0], y2: p[1] + portY(ii), type: d.inputs[ii].type });
      }
    };
    update(e.clientX, e.clientY);
    track(
      (ev) => update(ev.clientX, ev.clientY),
      (ev) => {
        setTemp(null);
        const el = document.elementFromPoint(ev.clientX, ev.clientY)?.closest("[data-port]") as HTMLElement | null;
        if (!el) return;
        const k2 = el.dataset.port,
          n2 = el.dataset.node!,
          s2 = el.dataset.sock!;
        if (from && k2 === "in") {
          if (wouldCycle(S.graph, from.node, n2)) return;
          if (draggedFrom && !(draggedFrom.node === n2 && draggedFrom.sock === s2))
            S.disconnect(draggedFrom.node, draggedFrom.sock);
          S.connect(from.node, from.out, n2, s2);
        } else if (toIn && k2 === "out") S.connect(n2, s2, toIn.node, toIn.sock);
      },
    );
  };

  const onPointerDown = (e: React.PointerEvent) => {
    if (e.button !== 0 && e.button !== 1) return;
    const t = e.target as HTMLElement;
    if (t.closest("[data-menu]")) return;
    setMenu(null);
    const S = useStore.getState();
    const portEl = t.closest("[data-port]") as HTMLElement | null;
    const nodeEl = t.closest("[data-node]") as HTMLElement | null;
    if (portEl && e.button === 0) {
      setPending(null);
      e.preventDefault();
      startLink(portEl, e);
      return;
    }
    if (nodeEl && e.button === 0) {
      const id = nodeEl.dataset.node!;
      S.select(id);
      const n = S.graph.nodes.find((x) => x.id === id)!;
      const p0 = n.pos ?? [0, 0];
      const sx = e.clientX,
        sy = e.clientY;
      track((ev) => {
        const k = vRef.current.k;
        S.moveNode(id, [Math.round(p0[0] + (ev.clientX - sx) / k), Math.round(p0[1] + (ev.clientY - sy) / k)]);
      });
      return;
    }
    const sx = e.clientX,
      sy = e.clientY,
      v0 = vRef.current;
    let moved = false;
    track(
      (ev) => {
        moved = true;
        setV({ ...v0, x: v0.x + ev.clientX - sx, y: v0.y + ev.clientY - sy });
      },
      () => {
        if (!moved) S.select(null);
      },
    );
  };

  const openMenu = (cx: number, cy: number) => {
    const r = wrapRef.current!.getBoundingClientRect();
    const [gx, gy] = toGraph(cx, cy);
    setFilter("");
    setMenu({
      sx: clamp(cx, r.left + 4, r.right - 230),
      sy: clamp(cy, r.top + 4, Math.max(r.top + 4, window.innerHeight - 330)),
      gx,
      gy,
    });
  };

  const byId = useMemo(() => new Map(graph.nodes.map((n) => [n.id, n])), [graph.nodes]);
  const wires = useMemo(() => {
    const out: { key: string; d: string; type: SocketType; hot: boolean }[] = [];
    for (const n of graph.nodes) {
      const nd = NODE_DEFS[n.type];
      for (const [inp, link] of Object.entries(n.in ?? {})) {
        const [sid, so] = parseLink(link);
        const s = byId.get(sid);
        if (!s) continue;
        const sd = NODE_DEFS[s.type];
        const oi = Math.max(
          0,
          sd.outputs.findIndex((o) => o.name === (so ?? sd.outputs[0]?.name)),
        );
        const ii = nd.inputs.findIndex((i) => i.name === inp);
        if (ii < 0 || !sd.outputs[oi]) continue;
        const sp = s.pos ?? [0, 0],
          np = n.pos ?? [0, 0];
        out.push({
          key: `${n.id}.${inp}`,
          d: wirePath(sp[0] + NODE_W, sp[1] + portY(oi), np[0], np[1] + portY(ii)),
          type: sd.outputs[oi].type,
          hot: selected === n.id || selected === s.id,
        });
      }
    }
    return out;
  }, [graph.nodes, byId, selected]);

  const items = NODE_LIST.filter(
    (d) =>
      d.type !== "output" &&
      `${d.label} ${t(d.label)} ${d.type} ${d.category} ${t(d.category)}`.toLowerCase().includes(filter.toLowerCase()),
  );

  return (
    <div
      ref={wrapRef}
      className="ne-bg absolute inset-0 overflow-hidden"
      style={{
        backgroundSize: `${24 * v.k}px ${24 * v.k}px`,
        backgroundPosition: `${v.x}px ${v.y}px`,
        touchAction: "none",
      }}
      role="region"
      aria-label={t("Редактор графа материала")}
      aria-describedby="graph-keyboard-help"
      onFocus={(e) => revealFocused(e.target as HTMLElement)}
      onKeyDown={(e) => {
        if (e.key === "Escape" && pending) {
          e.preventDefault();
          e.stopPropagation();
          setPending(null);
          setAnnouncement(t("Создание связи отменено"));
        }
      }}
      onPointerDown={onPointerDown}
      onDoubleClick={(e) => {
        if (!(e.target as HTMLElement).closest("[data-node],[data-menu]")) openMenu(e.clientX, e.clientY);
      }}
    >
      <div
        style={{
          position: "absolute",
          left: 0,
          top: 0,
          transformOrigin: "0 0",
          transform: `translate(${v.x}px, ${v.y}px) scale(${v.k})`,
        }}
      >
        <svg
          width={1}
          height={1}
          style={{ position: "absolute", left: 0, top: 0, overflow: "visible", pointerEvents: "none" }}
        >
          {wires.map((w) => (
            <path
              key={w.key}
              d={w.d}
              fill="none"
              stroke={w.hot ? "var(--color-fg)" : TYPE_COLOR[w.type]}
              strokeOpacity={w.hot ? 0.95 : 0.6}
              strokeWidth={w.hot ? 2 : 1.5}
            />
          ))}
          {temp && (
            <path
              d={wirePath(temp.x1, temp.y1, temp.x2, temp.y2)}
              fill="none"
              stroke={TYPE_COLOR[temp.type]}
              strokeWidth={2}
              strokeDasharray="4 3"
            />
          )}
        </svg>
        {graph.nodes.map((n) => {
          const def = NODE_DEFS[n.type];
          const p = n.pos ?? [0, 0];
          const rows = Math.max(def.inputs.length, def.outputs.length, 1);
          const previewing = channel === "node" && selected === n.id;
          return (
            <div
              key={n.id}
              data-node={n.id}
              className={`ne-node ${selected === n.id ? "sel" : ""}`}
              style={{
                left: p[0],
                top: p[1],
                width: NODE_W,
                height: nodeHeight(n.type),
                ["--cat" as string]: CAT_COLOR[def.category],
              }}
            >
              <div className="ne-head" style={{ height: HEAD_H }}>
                <button
                  data-node-head={n.id}
                  className="ne-head-button"
                  aria-label={`${t("Узел")} ${t(def.label)}, ${n.id}`}
                  aria-pressed={selected === n.id}
                  onClick={() => useStore.getState().select(n.id)}
                  onKeyDown={(e) => {
                    const directions: Record<string, [number, number]> = {
                      ArrowLeft: [-1, 0],
                      ArrowRight: [1, 0],
                      ArrowUp: [0, -1],
                      ArrowDown: [0, 1],
                    };
                    const delta = directions[e.key];
                    if (delta) {
                      e.preventDefault();
                      e.stopPropagation();
                      const step = e.shiftKey ? 50 : 10;
                      const current = useStore.getState().graph.nodes.find((node) => node.id === n.id)?.pos ?? [0, 0];
                      useStore.getState().select(n.id);
                      useStore
                        .getState()
                        .moveNode(n.id, [current[0] + delta[0] * step, current[1] + delta[1] * step], true);
                      setAnnouncement(
                        `${t("Узел")} ${n.id}: ${current[0] + delta[0] * step}, ${current[1] + delta[1] * step}`,
                      );
                      const target = e.currentTarget;
                      requestAnimationFrame(() => revealFocused(target));
                    } else if (e.key === "Delete" || e.key === "Backspace") {
                      e.preventDefault();
                      e.stopPropagation();
                      if (n.type === "output") {
                        setAnnouncement(t("Выходной узел удалить нельзя"));
                        return;
                      }
                      useStore.getState().removeNode(n.id);
                      setPending(null);
                      setAnnouncement(language === "en" ? `Node ${n.id} deleted` : `Узел ${n.id} удалён`);
                      requestAnimationFrame(() => addButtonRef.current?.focus());
                    }
                  }}
                >
                  <span className="truncate">{t(def.label)}</span>
                </button>
                {previewing && (
                  <span className="ml-auto text-acc" aria-hidden="true">
                    ●
                  </span>
                )}
              </div>
              <div style={{ padding: `${PAD}px 0` }}>
                {Array.from({ length: rows }).map((_, i) => {
                  const inp = def.inputs[i],
                    out = def.outputs[i];
                  const linked = inp ? !!n.in?.[inp.name] : false;
                  let valTxt = "";
                  if (inp && !linked && inp.type === "f")
                    valTxt = Number(Number(n.params?.[inp.name] ?? defaultValue(def, inp.name)).toFixed(2)).toString();
                  return (
                    <div key={i} className="relative flex items-center justify-between" style={{ height: ROW_H }}>
                      <div className="relative flex min-w-0 items-center gap-1.5 pl-3">
                        {inp && (
                          <button
                            type="button"
                            className="ne-port in"
                            aria-label={
                              language === "en"
                                ? `Input ${t(inp.label)}, node ${t(def.label)}, ${n.id}${linked ? ", connected" : ", not connected"}`
                                : `Вход ${inp.label}, узел ${def.label}, ${n.id}${linked ? ", подключён" : ", не подключён"}`
                            }
                            aria-pressed={pending?.kind === "in" && pending.node === n.id && pending.sock === inp.name}
                            onClick={(e) => {
                              if (e.detail === 0) activatePort("in", n.id, inp.name);
                            }}
                            onKeyDown={(e) => {
                              if (e.key === "Enter" || e.key === " ") {
                                e.preventDefault();
                                e.stopPropagation();
                                activatePort("in", n.id, inp.name);
                              } else if (e.key === "Delete" || e.key === "Backspace") {
                                e.preventDefault();
                                e.stopPropagation();
                                if (linked) {
                                  useStore.getState().disconnect(n.id, inp.name);
                                  setPending(null);
                                  setAnnouncement(
                                    language === "en"
                                      ? `Input ${n.id}.${inp.name} disconnected`
                                      : `Вход ${n.id}.${inp.name} отсоединён`,
                                  );
                                }
                              }
                            }}
                            data-port="in"
                            data-node={n.id}
                            data-sock={inp.name}
                            style={{ background: TYPE_COLOR[inp.type], opacity: linked ? 1 : 0.55 }}
                          />
                        )}
                        <span className="truncate text-dim">{inp && t(inp.label)}</span>
                        {valTxt && <span className="mono text-[9.5px] text-mute">{valTxt}</span>}
                        {inp && !linked && inp.type === "c" && (
                          <span
                            className="h-2 w-2 border border-line2"
                            style={{ background: String(n.params?.[inp.name] ?? defaultValue(def, inp.name)) }}
                          />
                        )}
                      </div>
                      <div className="relative pr-3">
                        {out && (
                          <button
                            type="button"
                            className="ne-port out"
                            aria-label={
                              language === "en"
                                ? `Output ${t(out.label)}, node ${t(def.label)}, ${n.id}`
                                : `Выход ${out.label}, узел ${def.label}, ${n.id}`
                            }
                            aria-pressed={pending?.kind === "out" && pending.node === n.id && pending.sock === out.name}
                            onClick={(e) => {
                              if (e.detail === 0) activatePort("out", n.id, out.name);
                            }}
                            onKeyDown={(e) => {
                              if (e.key === "Enter" || e.key === " ") {
                                e.preventDefault();
                                e.stopPropagation();
                                activatePort("out", n.id, out.name);
                              }
                            }}
                            data-port="out"
                            data-node={n.id}
                            data-sock={out.name}
                            style={{ background: TYPE_COLOR[out.type] }}
                          />
                        )}
                        <span className="truncate text-dim">{out && t(out.label)}</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>

      <div className="absolute right-2 top-2 flex gap-1" onPointerDown={(e) => e.stopPropagation()}>
        <button
          ref={addButtonRef}
          data-add-node
          className="!bg-bg1"
          onClick={() => {
            const r = wrapRef.current!.getBoundingClientRect();
            openMenu(r.left + r.width / 2, r.top + 60);
          }}
        >
          {t("+ Узел")}
        </button>
        <button
          className="!bg-bg1"
          onClick={() => {
            useStore.getState().relayout();
            setTimeout(fit, 30);
          }}
        >
          {t("Раскладка")}
        </button>
        <button className="!bg-bg1" onClick={() => zoom(1.25)} aria-label={t("Увеличить граф")}>
          +
        </button>
        <button className="!bg-bg1" onClick={() => zoom(0.8)} aria-label={t("Уменьшить граф")}>
          −
        </button>
        <button className="!bg-bg1" onClick={fit}>
          {t("Вписать")}
        </button>
      </div>
      <div
        id="graph-keyboard-help"
        className="mono pointer-events-none absolute bottom-1.5 left-2.5 text-[9.5px] text-mute"
      >
        {t(
          "Tab — узлы и порты · Enter — выбрать / связать · Escape — отмена · Del — удалить / отсоединить · стрелки — переместить (Shift: 50)",
        )}
      </div>
      <div role="status" aria-live="polite" className="sr-only">
        {announcement}
      </div>

      {menu && (
        <div
          data-menu
          className="fixed z-50 flex max-h-[320px] w-[226px] flex-col border border-line2 bg-bg1 shadow-2xl"
          style={{ left: menu.sx, top: menu.sy }}
        >
          <input
            autoFocus
            type="text"
            className="m-1.5"
            placeholder={t("Поиск узла…")}
            aria-label={t("Поиск узла…")}
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                e.preventDefault();
                e.stopPropagation();
                closeMenu();
              }
              if (e.key === "Enter" && items[0]) {
                e.preventDefault();
                addFromMenu(items[0].type);
              }
            }}
          />
          <div className="overflow-y-auto pb-1">
            {CATEGORIES.map((c) => {
              const its = items.filter((d) => d.category === c);
              if (!its.length) return null;
              return (
                <div key={c}>
                  <div className="lbl px-2.5 pb-0.5 pt-1.5" style={{ color: CAT_COLOR[c] }}>
                    {t(c)}
                  </div>
                  {its.map((d) => (
                    <button
                      key={d.type}
                      className="!block !h-auto !w-full !border-0 !px-2.5 !py-1 text-left hover:bg-bg3"
                      title={d.desc ? t(d.desc) : undefined}
                      onKeyDown={(e) => {
                        if (e.key === "Escape") {
                          e.preventDefault();
                          e.stopPropagation();
                          closeMenu();
                        }
                      }}
                      onClick={() => addFromMenu(d.type)}
                    >
                      {t(d.label)}
                    </button>
                  ))}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
