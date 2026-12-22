// Dependency-free SVG charts in the reference dashboard's gold style.
import { ar } from "/assets/lib.js";
const G = ["#f2c230", "#8d90b3", "#6c6f93", "#55587a", "#45486a", "#3a3d5e"];
export const ACCENT = "#f2c230", GREY = "#7b7ea3";
const LTR = () => document.documentElement.lang === "en";
const cut = (s, n) => { s = String(s); return s.length > n ? s.slice(0, n - 1) + "…" : s; };
const short = (n) => { n = Number(n || 0); if (n >= 1e6) return `${Math.round(n / 1e5) / 10}M`; if (n >= 1e3) return `${Math.round(n / 100) / 10}K`; return String(Math.round(n)); };
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

// Area + line with point labels (like "Sum of Sales by Month").
export function area(values, labels, { h = 150, color = G[0], fmt = short, labelsEvery, name, peak = true } = {}) {
  const w = 420, pad = { t: 22, r: 10, b: 34, l: 10 };
  const n = values.length;
  if (!n) return "";
  const max = Math.max(1, ...values);
  const x = (i) => pad.l + (n === 1 ? (w - pad.l - pad.r) / 2 : (i * (w - pad.l - pad.r)) / (n - 1));
  const y = (v) => pad.t + (1 - v / max) * (h - pad.t - pad.b);
  const pts = values.map((v, i) => [x(i), y(v)]);
  const line = pts.map((p, i) => `${i ? "L" : "M"}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join("");
  const fill = `${line}L${x(n - 1)},${h - pad.b}L${x(0)},${h - pad.b}Z`;
  const step = labelsEvery || Math.ceil(n / 8);
  const peakIdx = values.indexOf(Math.max(...values));
  return `<svg class="chart" viewBox="0 0 ${w} ${h}" role="img" aria-label="رسم بياني">
    <defs><linearGradient id="ga${color.slice(1)}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${color}" stop-opacity=".45"/><stop offset="1" stop-color="${color}" stop-opacity=".04"/></linearGradient></defs>
    <path d="${fill}" fill="url(#ga${color.slice(1)})"/><path d="${line}" fill="none" stroke="${color}" stroke-width="2.4" stroke-linejoin="round"/>
    ${pts.map((p, i) => `<circle cx="${p[0]}" cy="${p[1]}" r="${n > 40 ? 0 : 3.6}" fill="${color}"><title>${esc(labels[i])}: ${ar(values[i])}</title></circle>`).join("")}
    ${pts.map((p, i) => (i % step === 0 || i === peakIdx) && values[i] ? `<text class="lbl" x="${p[0]}" y="${p[1] - 8}" text-anchor="middle">${fmt(values[i])}</text>` : "").join("")}
    ${peak && Math.max(...values) > 0 ? `<circle cx="${pts[peakIdx][0]}" cy="${pts[peakIdx][1]}" r="7" fill="none" stroke="${color}" stroke-width="2"/>` : ""}
    ${name ? `<text class="lbl" x="${pts[n - 1][0] - 4}" y="${pts[n - 1][1] - 10}" text-anchor="end" fill="${color}" style="fill:${color}">${esc(name)}</text>` : ""}
    ${labels.map((l, i) => (i % step === 0 ? `<text x="${x(i)}" y="${h - 10}" text-anchor="middle" transform="rotate(-28 ${x(i)} ${h - 10})">${esc(l)}</text>` : "")).join("")}
  </svg>`;
}

// Donut with outside labels (like "Sum of Discounts by Discount Band").
export function donut(parts, { size = 220, colors = G, center } = {}) {
  const total = parts.reduce((a, p) => a + (p.value || 0), 0);
  const r = 70, cx = size / 2, cy = size / 2, sw = 34;
  if (!total) return `<svg class="chart" viewBox="0 0 ${size} ${size}"><circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="#3a3d63" stroke-width="${sw}"/><text x="${cx}" y="${cy + 4}" text-anchor="middle">لا بيانات</text></svg>`;
  let a0 = -Math.PI / 2;
  const segs = parts.map((p, i) => {
    const frac = (p.value || 0) / total, a1 = a0 + frac * Math.PI * 2;
    const large = frac > 0.5 ? 1 : 0;
    const P = (a, rr = r) => [cx + rr * Math.cos(a), cy + rr * Math.sin(a)];
    const [x0, y0] = P(a0), [x1, y1] = P(a1 - 0.0001);
    const mid = (a0 + a1) / 2, [lx, ly] = P(mid, r + sw / 2 + 14);
    const s = frac > 0 ? `<path d="M${x0},${y0} A${r},${r} 0 ${large} 1 ${x1},${y1}" fill="none" stroke="${p.color || colors[i % colors.length]}" stroke-width="${sw}"><title>${esc(p.label)}: ${ar(p.value)}</title></path>
      ${frac > 0.04 ? `<text class="lbl" x="${lx}" y="${ly}" text-anchor="${Math.cos(mid) > 0.2 ? "start" : Math.cos(mid) < -0.2 ? "end" : "middle"}" dominant-baseline="middle">${esc(p.label)} ${ar(Math.round(frac * 1000) / 10)}٪</text>` : ""}` : "";
    a0 = a1;
    return s;
  }).join("");
  return `<svg class="chart" viewBox="-40 0 ${size + 80} ${size}" role="img">${segs}${center ? `<text x="${cx}" y="${cy - 2}" text-anchor="middle" class="lbl" style="font-size:22px">${esc(center[0])}</text><text x="${cx}" y="${cy + 18}" text-anchor="middle">${esc(center[1])}</text>` : ""}</svg>`;
}

// Horizontal bars with value labels (like "Sum of Sales by Product").
export function hbars(rows, { fmt = short, color = ACCENT, rest = GREY, full = (v) => ar(v) } = {}) {
  if (!rows.length) return '<p class="muted" style="text-align:center">لا بيانات بعد</p>';
  const w = 420, bh = 24, gap = 10, lw = 120, h = rows.length * (bh + gap) + 4;
  const max = Math.max(1, ...rows.map((r) => r.value));
  return `<svg class="chart" viewBox="0 0 ${w} ${h}" role="img">${rows.map((r, i) => {
    const y = i * (bh + gap), bw = Math.max(2, ((w - lw - 50) * r.value) / max);
    const fill = r.color || (i === 0 ? color : rest);
    if (LTR()) return `<g><title>${esc(r.label)}: ${full(r.value)}</title><text x="4" y="${y + bh / 2 + 4}" text-anchor="start">${esc(cut(r.label, 18))}</text>
      <rect x="${lw}" y="${y}" width="${bw}" height="${bh}" fill="${fill}" rx="2"/>
      <text class="lbl" x="${lw + bw + 6}" y="${y + bh / 2 + 4}" text-anchor="start">${fmt(r.value)}</text></g>`;
    return `<g><title>${esc(r.label)}: ${full(r.value)}</title><text x="${w - 4}" y="${y + bh / 2 + 4}" text-anchor="end">${esc(cut(r.label, 18))}</text>
      <rect x="${w - lw - bw}" y="${y}" width="${bw}" height="${bh}" fill="${fill}" rx="2"/>
      <text class="lbl" x="${w - lw - bw - 6}" y="${y + bh / 2 + 4}" text-anchor="end">${fmt(r.value)}</text></g>`;
  }).join("")}</svg>`;
}

// Vertical bars (like "Sum of Sales by Segment").
export function vbars(rows, { h = 190, fmt = short, color = ACCENT, rest = GREY } = {}) {
  const top = Math.max(...rows.map((r) => r.value));
  if (!rows.length) return '<p class="muted" style="text-align:center">لا بيانات بعد</p>';
  const w = 420, pad = 34, n = rows.length, slot = (w - 20) / n, bw = Math.min(56, slot * 0.62);
  const max = Math.max(1, ...rows.map((r) => r.value));
  return `<svg class="chart" viewBox="0 0 ${w} ${h}" role="img">${rows.map((r, i) => {
    const x = (LTR() ? 10 + slot * (i + 0.5) : w - 10 - slot * (i + 0.5)) - bw / 2, bhh = Math.max(2, ((h - pad - 24) * r.value) / max), y = h - pad - bhh;
    return `<rect x="${x}" y="${y}" width="${bw}" height="${bhh}" fill="${r.color || (r.value === top ? color : rest)}"><title>${esc(r.label)}: ${ar(r.value)}</title></rect>
      <text class="lbl" x="${x + bw / 2}" y="${y - 6}" text-anchor="middle">${fmt(r.value)}</text>
      <text x="${x + bw / 2}" y="${h - pad + 16}" text-anchor="middle">${esc(cut(r.label, 12))}</text>`;
  }).join("")}</svg>`;
}

export function spark(values, color = G[0]) {
  if (!values || values.length < 2) return "";
  const w = 120, h = 26, max = Math.max(1, ...values);
  const d = values.map((v, i) => `${i ? "L" : "M"}${((i * w) / (values.length - 1)).toFixed(1)},${(h - (v / max) * (h - 3) - 1).toFixed(1)}`).join("");
  return `<svg class="sp" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none"><path d="${d}" fill="none" stroke="${color}" stroke-width="1.6"/></svg>`;
}
export { short };
