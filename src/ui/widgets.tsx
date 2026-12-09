import { createContext, useContext, useState, type ReactNode } from "react";
import type { ParamDef, ParamValue, RampStop, SocketDef } from "@/lib/procmat/types";

const LabelContext = createContext("");

export function Section({ title, right, children }: { title: string; right?: ReactNode; children: ReactNode }) {
  return (
    <div className="border-b border-line px-3 py-2.5">
      <div className="mb-2 flex items-center justify-between">
        <span className="lbl">{title}</span>
        {right}
      </div>
      <div className="flex flex-col gap-1.5">{children}</div>
    </div>
  );
}

export function Row({ label, children, title }: { label: string; children: ReactNode; title?: string }) {
  return (
    <div className="flex min-h-[22px] items-center gap-2">
      <span className="w-[112px] shrink-0 truncate text-dim" title={title ?? label}>
        {label}
      </span>
      <div className="flex min-w-0 flex-1 items-center justify-end gap-2">
        <LabelContext.Provider value={label}>{children}</LabelContext.Provider>
      </div>
    </div>
  );
}

function NumInput({ value, step, onCommit }: { value: number; step: number; onCommit: (v: number) => void }) {
  const label = useContext(LabelContext);
  const [txt, setTxt] = useState<string | null>(null);
  const shown = String(Number(value.toFixed(4)));
  return (
    <input
      type="number"
      aria-label={label ? `${label}, число` : "Число"}
      step={step}
      value={txt ?? shown}
      onFocus={() => setTxt(shown)}
      onChange={(e) => {
        setTxt(e.target.value);
        const v = parseFloat(e.target.value);
        if (!Number.isNaN(v)) onCommit(v);
      }}
      onBlur={() => setTxt(null)}
    />
  );
}

export function Num({
  value,
  min,
  max,
  step = 0.01,
  onChange,
  int,
}: {
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (v: number) => void;
  int?: boolean;
}) {
  const label = useContext(LabelContext);
  return (
    <>
      <input
        type="range"
        aria-label={label ? `${label}, ползунок` : "Ползунок"}
        className="slim"
        min={min}
        max={max}
        step={step}
        value={Math.min(max, Math.max(min, value))}
        onChange={(e) => onChange(+e.target.value)}
      />
      <NumInput value={value} step={step} onCommit={(v) => onChange(int ? Math.round(v) : v)} />
    </>
  );
}

export function ColorInput({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const label = useContext(LabelContext);
  return (
    <>
      <span className="mono text-[10.5px] text-mute">{value}</span>
      <input
        type="color"
        aria-label={label || "Цвет"}
        value={/^#[0-9a-fA-F]{6}$/.test(value) ? value : "#808080"}
        onChange={(e) => onChange(e.target.value)}
      />
    </>
  );
}

function RampEditor({
  label,
  value,
  onChange,
}: {
  label: string;
  value: RampStop[];
  onChange: (v: RampStop[]) => void;
}) {
  // Всегда работаем с отсортированным порядком: градиент, список и индексы совпадают.
  const sorted = [...value].sort((a, b) => a.p - b.p);
  const grad = `linear-gradient(to right, ${sorted.map((s) => `${s.c} ${(s.p * 100).toFixed(1)}%`).join(", ")})`;
  const set = (i: number, patch: Partial<RampStop>) =>
    onChange(sorted.map((s, k) => (k === i ? { ...s, ...patch } : s)));
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center justify-between">
        <span className="text-dim">{label}</span>
        <button
          className="ghost"
          style={{ height: 20 }}
          disabled={value.length >= 8}
          onClick={() => {
            const mid = sorted.length > 1 ? (sorted[sorted.length - 2].p + sorted[sorted.length - 1].p) / 2 : 0.5;
            onChange([...sorted, { p: mid, c: sorted[sorted.length - 1]?.c ?? "#808080" }]);
          }}
        >
          + стоп
        </button>
      </div>
      <div className="h-3 border border-line2" style={{ background: grad }} />
      {sorted.map((s, i) => (
        <div key={i} className="flex items-center gap-2">
          <input
            type="range"
            aria-label={`${label}, позиция стопа ${i + 1}`}
            className="slim"
            min={0}
            max={1}
            step={0.005}
            value={s.p}
            onChange={(e) => set(i, { p: +e.target.value })}
          />
          <LabelContext.Provider value={`${label}, позиция стопа ${i + 1}`}>
            <NumInput value={s.p} step={0.01} onCommit={(v) => set(i, { p: Math.min(1, Math.max(0, v)) })} />
          </LabelContext.Provider>
          <input
            type="color"
            aria-label={`${label}, цвет стопа ${i + 1}`}
            value={s.c}
            onChange={(e) => set(i, { c: e.target.value })}
          />
          <button
            className="ghost"
            style={{ width: 22, padding: 0, height: 20 }}
            disabled={value.length <= 2}
            aria-label={`${label}, удалить стоп ${i + 1}`}
            onClick={() => onChange(sorted.filter((_, k) => k !== i))}
          >
            ×
          </button>
        </div>
      ))}
    </div>
  );
}

export function ParamWidget({
  def,
  value,
  onChange,
}: {
  def: ParamDef;
  value: ParamValue;
  onChange: (v: ParamValue) => void;
}) {
  switch (def.kind) {
    case "float":
    case "int":
      if (def.key === "seed")
        return (
          <Row label="Seed">
            <NumInput value={Number(value)} step={1} onCommit={(v) => onChange(Math.round(v))} />
            <button
              style={{ width: 26, padding: 0 }}
              title="Случайный seed"
              onClick={() => onChange(Math.floor(Math.random() * 9999))}
            >
              ⚄
            </button>
          </Row>
        );
      return (
        <Row label={def.label}>
          <Num
            value={Number(value)}
            min={def.min ?? 0}
            max={def.max ?? 1}
            step={def.step ?? 0.01}
            int={def.kind === "int"}
            onChange={onChange}
          />
        </Row>
      );
    case "bool":
      return (
        <Row label={def.label}>
          <input
            type="checkbox"
            aria-label={def.label}
            checked={!!value}
            onChange={(e) => onChange(e.target.checked)}
          />
        </Row>
      );
    case "enum":
      return (
        <Row label={def.label}>
          <select aria-label={def.label} value={String(value)} onChange={(e) => onChange(e.target.value)}>
            {def.options!.map((o) => (
              <option key={o} value={o}>
                {o}
              </option>
            ))}
          </select>
        </Row>
      );
    case "color":
      return (
        <Row label={def.label}>
          <ColorInput value={String(value)} onChange={onChange} />
        </Row>
      );
    case "ramp":
      return <RampEditor label={def.label} value={value as RampStop[]} onChange={onChange} />;
  }
}

export function SocketWidget({
  def,
  value,
  onChange,
}: {
  def: SocketDef;
  value: ParamValue;
  onChange: (v: ParamValue) => void;
}) {
  if (def.type === "c")
    return (
      <Row label={def.label}>
        <ColorInput value={String(value)} onChange={onChange} />
      </Row>
    );
  return (
    <Row label={def.label}>
      <Num value={Number(value)} min={def.min ?? 0} max={def.max ?? 1} step={def.step ?? 0.01} onChange={onChange} />
    </Row>
  );
}
