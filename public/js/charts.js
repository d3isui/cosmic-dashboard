import { html, useState, useRef, useEffect, fmt } from './lib.js';

function useWidth(def = 600) {
  const [el, setEl] = useState(null);
  const [w, setW] = useState(def);
  useEffect(() => {
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(([e]) => setW(Math.max(240, Math.round(e.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, [el]);
  return [setEl, w];
}
const niceMax = (m) => { if (m <= 5) return 5; const p = 10 ** Math.floor(Math.log10(m)); const n = m / p; return (n <= 2 ? 2 : n <= 5 ? 5 : 10) * p; };

// Players online over time. Downtime is shaded, so a gap means "server off", not "zero players".
export function OnlineChart({ points }) {
  const [hover, setHover] = useState(null);
  const ref = useRef();
  const [box, W] = useWidth();
  if (!points || points.length < 2) return html`<div class="empty">Player history fills in while the dashboard runs (one sample per minute).</div>`;
  const H = 200, L = 34, R = 10, T = 10, B = 24;
  const t0 = points[0].t, t1 = points[points.length - 1].t;
  const max = niceMax(Math.max(1, ...points.map((p) => p.p ?? 0)));
  const x = (t) => L + ((t - t0) / Math.max(1, t1 - t0)) * (W - L - R);
  const y = (v) => T + (1 - v / max) * (H - T - B);
  let d = '';
  let pen = false;
  const down = [];
  for (let i = 0; i < points.length; i++) {
    const p = points[i];
    if (p.p === null || p.p === undefined || !p.up) {
      pen = false;
      if (!p.up) { const nx = points[i + 1]?.t ?? p.t + 60000; down.push([x(p.t), x(nx)]); }
      continue;
    }
    d += `${pen ? 'L' : 'M'}${x(p.t).toFixed(1)},${y(p.p).toFixed(1)}`;
    pen = true;
  }
  const ticks = [0, max / 2, max];
  const span = t1 - t0;
  const xt = [0, 0.25, 0.5, 0.75, 1].map((f) => t0 + f * span);
  const lab = (t) => (span > 2 * 864e5 ? new Date(t).toLocaleDateString(undefined, { weekday: 'short', hour: 'numeric' }) : new Date(t).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' }));
  const onMove = (e) => {
    const r = ref.current.getBoundingClientRect();
    const px = ((e.clientX - r.left) / r.width) * W;
    const t = t0 + ((px - L) / (W - L - R)) * (t1 - t0);
    let best = points[0];
    for (const p of points) if (Math.abs(p.t - t) < Math.abs(best.t - t)) best = p;
    setHover(best);
  };
  return html`<div class="chart" ref=${box}>
    <svg ref=${ref} viewBox=${`0 0 ${W} ${H}`} role="img" aria-label="Players online over time" onMouseMove=${onMove} onMouseLeave=${() => setHover(null)}>
      ${down.map(([a, b]) => html`<rect x=${a} y=${T} width=${Math.max(1, b - a)} height=${H - T - B} fill="#fde1dd" opacity=".7" />`)}
      <g class="grid">${ticks.map((v) => html`<line x1=${L} x2=${W - R} y1=${y(v)} y2=${y(v)} />`)}</g>
      <g class="axis">
        ${ticks.map((v) => html`<text x=${L - 6} y=${y(v) + 4} text-anchor="end">${fmt(v)}</text>`)}
        ${xt.map((t, i) => html`<text x=${x(t)} y=${H - 6} text-anchor=${i === 0 ? 'start' : i === 4 ? 'end' : 'middle'}>${lab(t)}</text>`)}
      </g>
      <path d=${d} fill="none" stroke="#e07b16" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" />
      ${hover ? html`<line x1=${x(hover.t)} x2=${x(hover.t)} y1=${T} y2=${H - B} stroke="#7a8a9e" stroke-dasharray="3 3" />` : null}
      ${hover && hover.up && hover.p !== null ? html`<circle cx=${x(hover.t)} cy=${y(hover.p)} r="4.5" fill="#e07b16" stroke="#fff" stroke-width="2" />` : null}
    </svg>
    ${hover ? html`<div class="ctip" style=${`left:${(x(hover.t) / W) * 100}%;top:${((hover.up && hover.p !== null ? y(hover.p) : T + 20) / H) * 100}%`}>
      ${new Date(hover.t).toLocaleString(undefined, { weekday: 'short', hour: 'numeric', minute: '2-digit' })}: ${hover.up ? (hover.p === null ? 'online' : `${hover.p} online`) : 'server down'}
    </div>` : null}
  </div>`;
}

// Level distribution as columns (bucket = 10 levels).
export function LevelChart({ buckets }) {
  const [hover, setHover] = useState(null);
  const [box, W] = useWidth(360);
  if (!buckets?.length) return html`<div class="empty">No characters yet.</div>`;
  const all = [];
  for (let b = 0; b <= 200; b += 10) all.push({ bucket: b, n: buckets.find((x) => x.bucket === b)?.n ?? 0 });
  const H = 180, L = 30, R = 6, T = 10, B = 22;
  const max = niceMax(Math.max(...all.map((a) => a.n)));
  const bw = (W - L - R) / all.length;
  const y = (v) => T + (1 - v / max) * (H - T - B);
  return html`<div class="chart" ref=${box}>
    <svg viewBox=${`0 0 ${W} ${H}`} role="img" aria-label="Characters by level">
      <g class="grid">${[0, max / 2, max].map((v) => html`<line x1=${L} x2=${W - R} y1=${y(v)} y2=${y(v)} />`)}</g>
      <g class="axis">
        ${[0, max / 2, max].map((v) => html`<text x=${L - 6} y=${y(v) + 4} text-anchor="end">${fmt(v)}</text>`)}
        ${all.map((a, i) => (i % (W < 420 ? 4 : 2) === 0 ? html`<text x=${L + i * bw + bw / 2} y=${H - 6} text-anchor="middle">${a.bucket}</text>` : null))}
      </g>
      ${all.map((a, i) => {
        const h = Math.max(a.n ? 2 : 0, H - B - y(a.n));
        const x0 = L + i * bw + 1, w = bw - 2, y0 = H - B - h, r = Math.min(4, w / 2, h);
        const d = `M${x0},${H - B}V${y0 + r}Q${x0},${y0} ${x0 + r},${y0}H${x0 + w - r}Q${x0 + w},${y0} ${x0 + w},${y0 + r}V${H - B}Z`;
        return html`<g onMouseEnter=${() => setHover(a)} onMouseLeave=${() => setHover(null)}>
          <rect x=${L + i * bw} y=${T} width=${bw} height=${H - T - B} fill="transparent" />
          ${a.n ? html`<path d=${d} fill=${hover === a ? '#c9650c' : '#f08a24'} />` : null}
        </g>`;
      })}
    </svg>
    ${hover ? html`<div class="ctip" style=${`left:${((L + all.indexOf(hover) * bw + bw / 2) / W) * 100}%;top:${(y(hover.n) / H) * 100}%`}>
      Lv ${hover.bucket}${hover.bucket >= 200 ? '' : `–${hover.bucket + 9}`}: ${fmt(hover.n)} character${hover.n === 1 ? '' : 's'}</div>` : null}
  </div>`;
}

export function HBars({ data }) {
  const entries = Object.entries(data || {}).sort((a, b) => b[1] - a[1]);
  if (!entries.length) return html`<div class="empty">No characters yet.</div>`;
  const max = Math.max(...entries.map((e) => e[1]));
  return html`<div>${entries.map(([k, v]) => html`<div class="hbar"><span>${k}</span><span class="track"><span class="fill" style=${`display:block;width:${(v / max) * 100}%`}></span></span><span class="n">${fmt(v)}</span></div>`)}</div>`;
}
