import { useEffect, useId, useRef, useState, type CSSProperties } from "react";
import type { Block } from "../schema.ts";
import { Feedback, Inline, Legend, S, Segmented, fill, fmt, kindOf } from "./text.tsx";

type Of<T extends Block["type"]> = Extract<Block, { type: T }>;
const fillOf = (tone: "primary" | "accent") => (tone === "accent" ? "var(--c2)" : "var(--c1)");

// ── bars ─────────────────────────────────────────────────────────────────────────────────────

export function Bars({ b }: { b: Of<"bars"> }) {
  const [viewId, setViewId] = useState(b.views[0]!.id);
  const [tip, setTip] = useState<{ text: string; x: number; y: number } | null>(null);
  const plot = useRef<HTMLDivElement>(null);
  const view = b.views.find((v) => v.id === viewId)!;
  const X = (x: number) => 40 + (x / b.x.max) * 448;
  const Y = (v: number) => 190 - (v / b.y.max) * 160;

  // The tooltip is HTML over the SVG, so chart units are converted to rendered pixels.
  const showTip = (text: string, x: number, y: number) => {
    const box = plot.current;
    if (!box) return;
    const scale = box.getBoundingClientRect().width / 500;
    setTip({ text, x: x * scale, y: box.offsetTop + y * scale });
  };

  return (
    <>
      {b.views.length > 1 && <Segmented label={b.viewsLabel} options={b.views} value={viewId} onChange={setViewId} />}
      <div className="fig">
        <Legend items={b.legend} />
        <div ref={plot}>
          <svg viewBox="0 0 500 214" role="img" aria-label={`${b.y.label} / ${b.x.label}`}>
            {b.y.ticks.map((t) => (
              <g key={t}>
                <line x1="40" x2="488" y1={Y(t)} y2={Y(t)} stroke="var(--bd)" strokeWidth="1" />
                <text x="34" y={Y(t) + 4} textAnchor="end">{t}</text>
              </g>
            ))}
            {view.bars.map((bar) => {
              const x = X(bar.x) - 11, y = Y(bar.value), h = 190 - y;
              const text = `${bar.x}${b.x.unit ?? ""} · ${fmt(bar.value)}${b.y.unit ?? ""}`;
              return (
                <g key={bar.x}>
                  <path tabIndex={0} aria-label={text} fill={fillOf(bar.tone)}
                    d={h > 8 ? `M${x} 190 v${-(h - 4)} q0 -4 4 -4 h14 q4 0 4 4 v${h - 4} z` : `M${x} 190 v${-h} h22 v${h} z`}
                    onPointerEnter={() => showTip(text, X(bar.x), y)} onPointerLeave={() => setTip(null)}
                    onFocus={() => showTip(text, X(bar.x), y)} onBlur={() => setTip(null)} />
                  <text x={X(bar.x)} y={y - 6} textAnchor="middle" className="strong">{fmt(bar.value)}</text>
                </g>
              );
            })}
            {b.x.ticks.map((t) => <text key={t} x={X(t)} y="206" textAnchor="middle">{t}</text>)}
            {b.marker && (
              <>
                <line x1={X(b.marker.x)} x2={X(b.marker.x)} y1="14" y2="190" stroke="var(--fg)" strokeWidth="1.5" strokeDasharray="4 3" />
                <text x={X(b.marker.x) + 6} y="14" className="strong">{b.marker.label}</text>
              </>
            )}
          </svg>
        </div>
        {/* Outside the drawing, so the names can be as long as they need to be. */}
        <p className="axes" aria-hidden="true">{S.xAxis} <b>{b.x.label}</b> · {S.yAxis} <b>{b.y.label}</b></p>
        {tip && <div className="tip" style={{ left: tip.x, top: tip.y }}>{tip.text}</div>}
        {b.caption && <p className="cap"><Inline text={b.caption} /></p>}
      </div>
      {view.note && <div className="fbslot"><Feedback kind="info"><Inline text={view.note} /></Feedback></div>}
    </>
  );
}

// ── strip ────────────────────────────────────────────────────────────────────────────────────

type StripData = Of<"strip">["strips"][number];

function StripSvg({ s, marker }: { s: StripData; marker: number }) {
  const W = 500;
  const total = s.segments.reduce((sum, seg) => sum + seg.count, 0);
  const x = (W * marker) / 100;
  let left = 0;
  return (
    <svg viewBox="0 0 500 74" role="img" aria-label={s.title}>
      <text x="0" y="12" className="strong">{s.title}</text>
      {s.segments.map((seg, i) => {
        const w = (W * seg.count) / total, start = left;
        left += w;
        // A 2px gap separates segments without relying on colour alone.
        const gap = i < s.segments.length - 1 ? 2 : 0;
        return <rect key={i} x={start} y="30" width={Math.max(w - gap, 1)} height="26" rx={Math.min(4, w / 2)} fill={fillOf(seg.tone)} />;
      })}
      <path d={`M${x} 27 l-5 -8 h10 z`} fill="var(--fg)" />
      <line x1={x} y1="27" x2={x} y2="59" stroke="var(--fg)" strokeWidth="1.5" />
      <text x="0" y="71">{s.left}</text>
      <text x="500" y="71" textAnchor="end">{s.right}</text>
    </svg>
  );
}

export function Strip({ b, locked }: { b: Of<"strip">; locked: boolean }) {
  const uid = useId();
  const [viewId, setViewId] = useState<string | null>(null);
  const [p, setP] = useState(b.strips[0]!.marker);
  const view = b.views?.find((v) => v.id === viewId);
  const strips = [...b.strips, ...(view?.add ?? [])];

  let readout: string = S.locked;
  if (b.explore && !locked) {
    const s = b.strips[0]!;
    const total = s.segments.reduce((sum, seg) => sum + seg.count, 0);
    const rank = (p / 100) * total;
    let seen = 0;
    const segment = s.segments.find((seg) => (seen += seg.count) >= rank) ?? s.segments.at(-1)!;
    readout = fill(b.explore.readout, { p, value: segment.value, rank: fmt(Math.round(rank)) });
  }

  return (
    <>
      <div className="fig">
        <Legend items={b.legend} extra={b.markerLabel} />
        {strips.map((s, i) => <StripSvg key={i} s={s} marker={b.explore && i === 0 ? p : s.marker} />)}
        {b.explore && (
          <>
            <div className="ctl">
              <label htmlFor={uid}>{b.explore.label}</label>
              <input type="range" id={uid} min={b.explore.min} max={b.explore.max} value={p} disabled={locked} onChange={(e) => setP(+e.target.value)} />
              <output>p{p}</output>
            </div>
            <p className="readout"><Inline text={readout} /></p>
          </>
        )}
        {b.caption && <p className="cap"><Inline text={b.caption} /></p>}
      </div>
      {b.views && <Segmented label={b.viewsLabel} options={b.views} value={viewId} onChange={setViewId} />}
      {view?.note && <div className="fbslot"><Feedback kind={kindOf(view.note.verdict)}><Inline text={view.note.text} /></Feedback></div>}
    </>
  );
}

// ── flow ─────────────────────────────────────────────────────────────────────────────────────

type FlowNode = Of<"flow">["nodes"][number];
type Scene = Of<"flow">["scenes"][number];
type Placed = FlowNode & { cx: number; top: number; w: number; h: number; items: number[]; tall: boolean };

const STACK = { count: 7, item: 16, pitch: 22, w: 90 };
const TOP = 14, GAP = 14;
/** Playback: each step waits for the one before it; lines in a bundle leave slightly apart. */
const STEP_MS = 800, STAGGER_MS = 45;

const sizeOf = (node: FlowNode, tall: boolean) =>
  node.shape === "stack" ? { w: STACK.w, h: STACK.pitch * (STACK.count - 1) + STACK.item }
  : tall ? { w: 90, h: 88 }
  : { w: 80, h: 40 };

/** A box that receives a bundle of lines is drawn tall so the lines have somewhere to land. */
const receivesBundle = (scene: Scene, id: string) => scene.edges.some((e) => e.many && e.to === id);

function place(nodes: FlowNode[], scene: Scene, bodyHeight: number): Map<string, Placed> {
  const shown = nodes.filter((n) => !scene.show || scene.show.includes(n.id));
  const cols = [...new Set(shown.map((n) => n.col))].sort((a, b) => a - b);
  const placed = new Map<string, Placed>();
  cols.forEach((col, ci) => {
    const inCol = shown.filter((n) => n.col === col).map((n) => ({ n, tall: receivesBundle(scene, n.id), ...sizeOf(n, receivesBundle(scene, n.id)) }));
    const colHeight = inCol.reduce((sum, c) => sum + c.h, 0) + GAP * (inCol.length - 1);
    let top = TOP + (bodyHeight - colHeight) / 2;
    for (const c of inCol) {
      const items = c.n.shape === "stack" ? Array.from({ length: STACK.count }, (_, i) => top + i * STACK.pitch + STACK.item / 2) : [];
      placed.set(c.n.id, { ...c.n, cx: cols.length === 1 ? 250 : 60 + ci * (380 / (cols.length - 1)), top, w: c.w, h: c.h, items, tall: c.tall });
      top += c.h + GAP;
    }
  });
  return placed;
}

export function Flow({ b }: { b: Of<"flow"> }) {
  const uid = useId();
  const [sceneId, setSceneId] = useState(b.scenes[0]!.id);
  // The slider keeps its position per scene; a log scale stores the exponent.
  const [raw, setRaw] = useState<Record<string, number>>({});
  const [plays, setPlays] = useState(0);
  // Playback waits until the drawing is on screen, so a figure that opens below the fold is not over before it is seen.
  const drawing = useRef<HTMLDivElement>(null);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    if (seen || !drawing.current) return;
    // The bottom margin is the bar pinned to the window's foot, which covers what is behind it.
    const watcher = new IntersectionObserver(([entry]) => entry!.isIntersecting && setSeen(true), { threshold: 0.5, rootMargin: "0px 0px -80px 0px" });
    watcher.observe(drawing.current);
    return () => watcher.disconnect();
  }, [seen]);
  const scene = b.scenes.find((s) => s.id === sceneId)!;
  // Edges play one after another in the order listed; edges that share a `step` play together.
  const steps = [...new Set(scene.edges.map((e, i) => e.step ?? i + 1))].sort((x, y) => x - y);
  const delayOf = (edge: number) => steps.indexOf(scene.edges[edge]!.step ?? edge + 1) * STEP_MS;
  const param = scene.param;

  // Every scene uses the tallest scene's height, so the figure does not jump when the scene changes.
  const bodyHeight = Math.max(...b.scenes.map((s) => {
    const shown = b.nodes.filter((n) => !s.show || s.show.includes(n.id));
    return Math.max(...[...new Set(shown.map((n) => n.col))].map((col) => {
      const inCol = shown.filter((n) => n.col === col);
      return inCol.reduce((sum, n) => sum + sizeOf(n, receivesBundle(s, n.id)).h, 0) + GAP * (inCol.length - 1);
    }));
  }));
  const nodes = place(b.nodes, scene, bodyHeight);
  const labelY = TOP + bodyHeight + 20;

  const toRaw = (v: number) => (param?.scale === "log" ? Math.log10(v) : v);
  const position = param ? raw[scene.id] ?? toRaw(param.start) : 0;
  const value = param ? Math.min(param.max, Math.max(param.min, Math.round(param.scale === "log" ? 10 ** position : position))) : 0;
  const share = param ? (position - toRaw(param.min)) / (toRaw(param.max) - toRaw(param.min)) : 0;
  const notes = param?.notes?.filter((n) => (n.min === undefined || value >= n.min) && (n.max === undefined || value <= n.max)) ?? [];

  return (
    <>
      <div className="row">
        {b.scenes.length > 1 && <Segmented label={b.viewsLabel} options={b.scenes} value={sceneId} onChange={setSceneId} numbered />}
        <button type="button" className="btn ghost replay" onClick={() => setPlays(plays + 1)}>{S.replay}</button>
      </div>
      <div className={seen ? "fig" : "fig waiting"} ref={drawing}>
        <Legend items={b.legend} />
        {/* A new key remounts the drawing, which restarts its animation: on a scene change and on replay. */}
        <svg key={`${scene.id}-${plays}`} viewBox={`0 0 500 ${labelY + 8}`} role="img" aria-label={scene.label}>
          {scene.edges.flatMap((e, ei) => {
            const from = nodes.get(e.from), to = nodes.get(e.to);
            if (!from || !to) return [];
            const dir = from.cx < to.cx ? 1 : -1;
            const mid = (n: Placed) => (n.items.length ? n.items[Math.floor(n.items.length / 2)]! : n.top + n.h / 2);
            const x1 = from.cx + (dir * from.w) / 2, y1 = mid(from), x2 = to.cx - (dir * to.w) / 2;
            const ends = !e.many ? [mid(to)]
              : to.items.length ? to.items
              : Array.from({ length: 6 }, (_, i) => to.top + 10 + (i * (to.h - 20)) / 5);
            const width = e.scaled && param ? 1 + share * 4.86 : 2;
            return ends.flatMap((y2, i) => {
              // The dash is a little longer than the line so a round cap cannot show before the line is drawn.
              const length = Math.hypot(x2 - x1, y2 - y1) + 6;
              const motion = { "--len": length, "--dx": `${x2 - x1}px`, "--dy": `${y2 - y1}px`, animationDelay: `${delayOf(ei) + i * STAGGER_MS}ms` } as CSSProperties;
              return [
                <line key={`${ei}-${i}`} className="flow-line" x1={x1} y1={y1} x2={x2} y2={y2} stroke={fillOf(e.tone)} strokeWidth={width} strokeLinecap="round" strokeDasharray={length} style={motion} />,
                // The request itself, travelling from sender to receiver. It exists only while moving.
                <circle key={`${ei}-${i}-dot`} className="flow-dot" data-motion cx={x1} cy={y1} r="4.5" fill={fillOf(e.tone)} style={motion} />,
              ];
            });
          })}
          {[...nodes.values()].map((n) =>
            n.items.length ? (
              <g key={n.id}>
                {n.items.map((y) => <rect key={y} x={n.cx - n.w / 2} y={y - STACK.item / 2} width={n.w} height={STACK.item} rx="4" fill="var(--mut)" stroke="var(--bd)" />)}
                <text data-max={n.w - 8} x={n.cx} y={n.items[Math.floor(n.items.length / 2)]! + 4} textAnchor="middle">{n.label}</text>
              </g>
            ) : (
              <g key={n.id}>
                <rect x={n.cx - n.w / 2} y={n.top} width={n.w} height={n.h} rx="6" fill="var(--mut)" stroke="var(--bd)" />
                <text data-max={n.w - 8} x={n.cx} y={n.top + n.h / 2 + 4} textAnchor="middle" className="strong">{n.label}</text>
              </g>
            ),
          )}
          {/* Edge labels sit under the gap between the two columns they connect. */}
          {scene.edges.map((e, ei) => {
            const from = nodes.get(e.from), to = nodes.get(e.to);
            return e.label && from && to ? <text key={ei} className="flow-label" data-max={Math.abs(to.cx - from.cx) - 10} style={{ animationDelay: `${delayOf(ei)}ms` }} x={(from.cx + to.cx) / 2 + (from.cx < to.cx ? 1 : -1) * (from.w - to.w) / 4} y={labelY} textAnchor="middle">{e.label}</text> : null;
          })}
        </svg>
        {b.caption && <p className="cap"><Inline text={b.caption} /></p>}
      </div>
      <p>
        <Inline text={scene.text} />
        {scene.aside && <><br /><span className="small"><Inline text={scene.aside} /></span></>}
      </p>
      {param && (
        <>
          <div className="ctl">
            <label htmlFor={uid}>{param.label}</label>
            <input type="range" id={uid} min={toRaw(param.min)} max={toRaw(param.max)} step="any" value={position}
              onChange={(e) => setRaw({ ...raw, [scene.id]: +e.target.value })} />
            <output>{fmt(value)}{param.unit}</output>
          </div>
          <p className="readout">
            <Inline text={fill(param.readout, { value: fmt(value) })} />
            {notes.map((n, i) => <span key={i}> · <Inline text={n.text} /></span>)}
          </p>
        </>
      )}
      {scene.note && <div className="fbslot"><Feedback kind="info" label={scene.note.label}><Inline text={scene.note.text} /></Feedback></div>}
    </>
  );
}

// ── sandbox ──────────────────────────────────────────────────────────────────────────────────

/** Token names the sandbox contract promises, and the app variable each one comes from. */
const SANDBOX_TOKENS: [string, string][] = [
  ["--fg", "--fg"], ["--muted-fg", "--mutfg"], ["--muted", "--mut"], ["--card", "--cd"], ["--border", "--bd"],
  ["--primary", "--pritx"], ["--c1", "--c1"], ["--c2", "--c2"], ["--ok", "--ok"], ["--bad", "--bad"],
];

const SANDBOX_PARTS = `
*{box-sizing:border-box}
html,body{margin:0;background:transparent;color:var(--fg);font-size:15px;line-height:1.6}
p{margin:0 0 10px} button,input{font:inherit;color:inherit}
svg{display:block;width:100%;height:auto} svg text{fill:var(--muted-fg);font-size:12px}
.sb-legend{display:flex;gap:14px;flex-wrap:wrap;font-size:13px;color:var(--muted-fg);margin-bottom:4px}
.sb-mark{display:inline-block;width:10px;height:10px;margin-right:5px;vertical-align:-1px}
.sb-c1{background:var(--c1);border-radius:50%} .sb-c2{background:var(--c2);border-radius:2px}
.sb-cap{font-size:12px;color:var(--muted-fg);margin-top:4px}
.sb-ctl{display:grid;grid-template-columns:150px 1fr 76px;gap:10px;align-items:center;font-size:13px;margin:6px 0}
.sb-ctl output{text-align:right;font-variant-numeric:tabular-nums;font-weight:600}
input[type=range]{width:100%;accent-color:var(--primary);min-height:28px}
.sb-readout{font-size:14px;margin:6px 0;font-variant-numeric:tabular-nums} .sb-readout b{font-size:18px}
.sb-goal{border:1px dashed var(--border);border-radius:8px;padding:8px 12px;font-size:13px;margin-top:8px}
.sb-goal.sb-hit{border-style:solid;border-color:var(--ok)}
@media (max-width:480px){.sb-ctl{grid-template-columns:1fr 64px}.sb-ctl label{grid-column:1/-1}}
`;

/**
 * Reports the fragment's height to the screen, which cannot measure inside an isolated frame.
 * The height is the content's own, not scrollHeight: scrollHeight never drops below the frame's
 * current height, so the frame could grow but never shrink. It is sent once the fragment has run,
 * again on load, and whenever the content resizes.
 */
const SANDBOX_REPORTER = `<script>(()=>{const send=()=>parent.postMessage({sandboxHeight:Math.ceil(document.documentElement.getBoundingClientRect().height)},'*');send();addEventListener('load',send);new ResizeObserver(send).observe(document.documentElement)})()</script>`;

/**
 * Wraps a tutor-written fragment in a document that cannot reach the network, storage, or this page:
 * the frame has no same-origin access, and its CSP allows only inline style and script.
 */
function sandboxDocument(fragment: string, host: Element): string {
  const style = getComputedStyle(host);
  const tokens = SANDBOX_TOKENS.map(([name, from]) => `${name}:${style.getPropertyValue(from).trim()}`).join(";");
  return `<!doctype html><html><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src data:">
<meta name="color-scheme" content="light dark">
<style>:root{${tokens};font-family:${style.fontFamily}}${SANDBOX_PARTS}</style></head>
<body>${fragment}${SANDBOX_REPORTER}</body></html>`;
}

export function Sandbox({ b, base }: { b: Of<"sandbox">; base: string }) {
  const holder = useRef<HTMLDivElement>(null);
  const frame = useRef<HTMLIFrameElement>(null);
  const [doc, setDoc] = useState<string | null>(null);
  const [height, setHeight] = useState<number | null>(null);
  const [failed, setFailed] = useState(false);
  const loads = useRef(0);

  useEffect(() => {
    let live = true;
    const build = (fragment: string) => live && holder.current && setDoc(sandboxDocument(fragment, holder.current));
    let fragment = "";
    fetch(`${base}/${b.src}`)
      .then((r) => (r.ok ? r.text() : Promise.reject(new Error(String(r.status)))))
      .then((text) => { fragment = text; build(text); })
      .catch(() => live && setFailed(true));
    // Colours are copied into the frame, so they are copied again when the theme changes.
    const scheme = matchMedia("(prefers-color-scheme: dark)");
    const onScheme = () => fragment && build(fragment);
    scheme.addEventListener("change", onScheme);
    const onMessage = (e: MessageEvent) => {
      if (e.source === frame.current?.contentWindow && typeof e.data?.sandboxHeight === "number") setHeight(Math.ceil(e.data.sandboxHeight));
    };
    addEventListener("message", onMessage);
    return () => { live = false; scheme.removeEventListener("change", onScheme); removeEventListener("message", onMessage); };
  }, [base, b.src]);

  if (failed) return <Feedback kind="no">{S.sandboxStopped}</Feedback>;
  return (
    <div className="fig" ref={holder}>
      {/* The frame is created only once its document is ready, so it loads exactly one document. */}
      {doc !== null && <iframe ref={frame} className="sandbox" title={b.title} sandbox="allow-scripts" srcDoc={doc} style={{ height: height ?? 120 }} data-ready={height !== null}
        // The frame loads once, with the document it was given. A second load means the fragment sent it elsewhere, so it is removed.
        onLoad={() => { if (++loads.current > 1) setFailed(true); }} />}
      {b.caption && <p className="cap"><Inline text={b.caption} /></p>}
    </div>
  );
}
