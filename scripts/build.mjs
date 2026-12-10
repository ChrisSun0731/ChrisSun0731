#!/usr/bin/env node
// Draws every SVG under assets/ from data/profile.json and data/github.json.
// No dependencies:  node scripts/build.mjs
//
// The SVGs are self-contained dark cards, so they read the same on GitHub's
// light and dark themes. Animations are CSS (and a little SMIL), switched off
// for visitors who ask for reduced motion.

import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (p) => JSON.parse(readFileSync(join(ROOT, p), "utf8"));
const profile = read("data/profile.json");
const github = read("data/github.json");

// ---------------------------------------------------------------- tokens ----
const T = {
  bg: "#0f172a", // chart surface: the palette below is validated against it
  line: "#1e293b", // hairline grid
  axis: "#334155",
  border: "#243049",
  ink: "#f1f5f9",
  body: "#cbd5e1",
  ink2: "#94a3b8",
  ink3: "#64748b",
  font: `-apple-system, BlinkMacSystemFont, "Segoe UI", "Noto Sans", Helvetica, Arial, "PingFang TC", "Noto Sans TC", "Microsoft JhengHei", sans-serif`,
  mono: `ui-monospace, SFMono-Regular, "SF Mono", Menlo, Consolas, "Liberation Mono", monospace`,
};
// Categorical slots, dark steps (blue, orange, aqua, yellow pass every
// adjacent CVD and contrast check on T.bg; the first three pass all-pairs).
const C = { blue: "#338ced", orange: "#e76624", aqua: "#00a888", yellow: "#d28e05", violet: "#9887ef" };
// Lighter tints, for icons and decoration only, never for data.
const TINT = { blue: "#93c5fd", orange: "#fdba74", aqua: "#5eead4", yellow: "#fcd34d", violet: "#c4b5fd" };
const ON_FILL = { yellow: "#0b0b0b" }; // label colour inside a fill; white otherwise
const GOOD = { fill: "rgba(10,172,35,.14)", stroke: "#0aac23", ink: "#53c556" };
// Heatmap: one hue, dark (near zero) to bright, validated as an ordinal ramp.
const RAMP = ["#1e293b", "#0f4a96", "#1b64be", "#338ced", "#84b9f3"];

const P = 6; // transparent margin round every card, so neighbours keep a gap

// --------------------------------------------------------------- helpers ----
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const n1 = (v) => Math.round(v * 10) / 10;
const fmt = (v) => v.toLocaleString("en-US");
const delay = (s) => `style="animation-delay:${n1(s * 100) / 100}s"`;

// Rough text width for a system sans (slightly generous on purpose).
function charWidth(ch) {
  const c = ch.codePointAt(0);
  if (c >= 0x2e80) return 1.0;
  if (ch === " ") return 0.28;
  if ("il.,:;'|!".includes(ch)) return 0.27;
  if ("fjrt()[]-/·".includes(ch)) return 0.37;
  if ("mwMW".includes(ch)) return 0.86;
  if (/[A-Z]/.test(ch)) return 0.66;
  if (/[0-9]/.test(ch)) return 0.58;
  return 0.55;
}
const measure = (s, size, weight = 400) => [...String(s)].reduce((w, ch) => w + charWidth(ch), 0) * size * (weight >= 600 ? 1.06 : 1);
const measureMono = (s, size, spacing = 0) => [...String(s)].length * (size * 0.61 + spacing);

function wrap(text, size, max, weight = 400) {
  const lines = [];
  let line = "";
  for (const word of text.split(" ")) {
    const next = line ? `${line} ${word}` : word;
    if (line && measure(next, size, weight) > max) {
      lines.push(line);
      line = word;
    } else line = next;
  }
  if (line) lines.push(line);
  return lines;
}

const BASE_CSS = `
text{font-family:${T.font};fill:${T.ink}}
.mono{font-family:${T.mono}}
.i2{fill:${T.ink2}}.i3{fill:${T.ink3}}.ib{fill:${T.body}}
.rise{animation:rise .8s cubic-bezier(.2,.7,.2,1) both}
.fade{animation:fade .9s ease both}
.gx{transform-box:fill-box;transform-origin:0 50%;animation:gx 1.1s cubic-bezier(.2,.7,.2,1) both}
.gy{transform-box:fill-box;transform-origin:50% 100%;animation:gy 1.1s cubic-bezier(.2,.7,.2,1) both}
.pop{transform-box:fill-box;transform-origin:50% 50%;animation:pop .45s cubic-bezier(.2,.7,.3,1.3) both}
.draw{animation:draw 1s ease both}
@keyframes rise{from{opacity:0;transform:translateY(10px)}}
@keyframes fade{from{opacity:0}}
@keyframes gx{from{transform:scaleX(0)}}
@keyframes gy{from{transform:scaleY(0)}}
@keyframes pop{from{opacity:0;transform:scale(.2)}}
@keyframes draw{from{stroke-dashoffset:var(--len,100)}to{stroke-dashoffset:0}}
`;
const REDUCED = `@media (prefers-reduced-motion:reduce){*{animation:none!important}.motion{display:none}}`;

function svg({ w, h, title, desc, css = "", defs = "", body }) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="img" aria-labelledby="title desc">
<title id="title">${esc(title)}</title>
<desc id="desc">${esc(desc)}</desc>
<style>${BASE_CSS}${css}${REDUCED}</style>
<defs>${defs}</defs>
${body}
</svg>
`;
}

// The card itself: a rounded panel inside the transparent margin.
const panel = (w, h, extra = "") =>
  `<rect x="${P + 0.5}" y="${P + 0.5}" width="${w - 2 * P - 1}" height="${h - 2 * P - 1}" rx="14" fill="${T.bg}" stroke="${T.border}"/>${extra}`;
const clipPanel = (w, h, id = "clip") =>
  `<clipPath id="${id}"><rect x="${P}" y="${P}" width="${w - 2 * P}" height="${h - 2 * P}" rx="14"/></clipPath>`;

// Stroke icons on a 24px grid.
const ICON = {
  ticket: `<path d="M3 6h18v3.5a2.5 2.5 0 0 0 0 5V18H3v-3.5a2.5 2.5 0 0 0 0-5z"/><path d="M15 6.5v2M15 11v2M15 15.5v2"/>`,
  bag: `<path d="M5.5 8h13l-1 12.5h-11z"/><path d="M9 10.5V7a3 3 0 0 1 6 0v3.5"/>`,
  pin: `<path d="M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/>`,
  phone: `<rect x="7" y="2.5" width="10" height="19" rx="2.5"/><path d="M11 18.5h2"/>`,
  paper: `<path d="M5 4h11v15a2 2 0 0 0 2 2H6a1 1 0 0 1-1-1z"/><path d="M16 9h3v10a2 2 0 0 1-4 0"/><path d="M8 8h5M8 12h5M8 16h3"/>`,
  globe: `<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/>`,
  bell: `<path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15z"/><path d="M10 20.5a2 2 0 0 0 4 0"/>`,
  clock: `<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>`,
  check: `<path d="M5 12.5l4.5 4.5L19 7.5"/>`,
};
const GITHUB_MARK =
  "M8 0c4.42 0 8 3.58 8 8a8.013 8.013 0 0 1-5.45 7.59c-.4.08-.55-.17-.55-.38 0-.27.01-1.13.01-2.2 0-.75-.25-1.23-.54-1.48 1.78-.2 3.65-.88 3.65-3.95 0-.88-.31-1.59-.82-2.15.08-.2.36-1.02-.08-2.12 0 0-.67-.22-2.2.82-.64-.18-1.32-.27-2-.27-.68 0-1.36.09-2 .27-1.53-1.03-2.2-.82-2.2-.82-.44 1.1-.16 1.92-.08 2.12-.51.56-.82 1.28-.82 2.15 0 3.06 1.86 3.75 3.64 3.95-.23.2-.44.55-.51 1.07-.46.21-1.61.55-2.33-.66-.15-.24-.6-.83-1.23-.82-.67.01-.27.38.01.53.34.19.73.9.82 1.13.16.45.68 1.31 2.69.94 0 .67.01 1.3.01 1.49 0 .21-.15.45-.55.38A7.995 7.995 0 0 1 0 8c0-4.42 3.58-8 8-8Z";

function icon(name, x, y, size, color, width = 1.8) {
  if (name === "github")
    return `<path transform="translate(${x} ${y}) scale(${size / 16})" d="${GITHUB_MARK}" fill="${color}"/>`;
  return `<g transform="translate(${x} ${y}) scale(${size / 24})" fill="none" stroke="${color}" stroke-width="${(width * 24) / size}" stroke-linecap="round" stroke-linejoin="round">${ICON[name]}</g>`;
}

// Taipei dates as YYYY-MM-DD strings; all date maths in UTC on those strings.
const dayMs = 86400000;
const toDate = (iso) => new Date(`${iso}T00:00:00Z`);
const isoOf = (d) => d.toISOString().slice(0, 10);
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const prettyDate = (iso) => {
  const d = toDate(iso);
  return `${MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}, ${d.getUTCFullYear()}`;
};
const TODAY = github.today;

// ---------------------------------------------------------------- header ----
function header() {
  const W = 880, H = 300;
  const cx = 730, cy = 150, R = 104;
  const nodes = [
    { label: "Tickets", icon: "ticket" },
    { label: "Souvenir", icon: "bag" },
    { label: "Partners", icon: "pin" },
    { label: "CK App", icon: "phone" },
    { label: "Autonomist", icon: "paper" },
  ].map((n, i) => {
    const a = ((-90 + i * 72) * Math.PI) / 180;
    return { ...n, i, ux: Math.cos(a), uy: Math.sin(a), x: n1(cx + R * Math.cos(a)), y: n1(cy + R * Math.sin(a)) };
  });

  const chipsData = [
    { text: "Chairman · 80-1", color: C.orange },
    { text: "Speaker · 80-2", color: C.blue },
    { text: "Deputy · 79-2", color: C.blue },
    { text: "Editor · The Autonomist", color: C.aqua },
  ];
  let cxp = 48;
  const chips = chipsData
    .map((c, i) => {
      const w = Math.ceil(26 + measure(c.text, 12.5, 500) + 12);
      const g = `<g class="rise" ${delay(1.0 + i * 0.12)}><rect x="${cxp}" y="216" width="${w}" height="28" rx="14" fill="#131d33" stroke="${T.border}"/><circle cx="${cxp + 14}" cy="230" r="3.5" fill="${c.color}"/><text x="${cxp + 25}" y="234.5" font-size="12.5" font-weight="500" class="ib">${esc(c.text)}</text></g>`;
      cxp += w + 8;
      return g;
    })
    .join("");

  const spokes = nodes
    .map((n) => {
      const x1 = n1(cx + n.ux * 40), y1 = n1(cy + n.uy * 40), x2 = n1(cx + n.ux * (R - 24)), y2 = n1(cy + n.uy * (R - 24));
      const begin = n1(1.2 + n.i * 0.55);
      return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${T.axis}" stroke-width="1"/>
<circle r="2.6" fill="#bfdbfe" opacity="0" class="motion"><animateMotion path="M${x1} ${y1}L${x2} ${y2}" dur="2.75s" begin="${begin}s" repeatCount="indefinite"/><animate attributeName="opacity" values="0;1;1;0" keyTimes="0;.15;.75;1" dur="2.75s" begin="${begin}s" repeatCount="indefinite"/></circle>`;
    })
    .join("\n");

  const sats = nodes
    .map(
      (n) => `<g class="fade" ${delay(0.5 + n.i * 0.12)}><g class="float" style="animation-delay:-${n.i * 0.8}s">
<circle cx="${n.x}" cy="${n.y}" r="22" fill="${T.bg}" stroke="${T.axis}"/>
${icon(n.icon, n.x - 10, n.y - 10, 20, "#cbd5e1", 1.6)}
${
        n.uy < -0.9 // the top node's spoke runs underneath it, so its label goes to the side
          ? `<text x="${n1(n.x + 30)}" y="${n1(n.y + 4)}" font-size="11.5" class="i2">${n.label}</text>`
          : `<text x="${n.x}" y="${n1(n.y + 38)}" text-anchor="middle" font-size="11.5" class="i2">${n.label}</text>`
      }</g></g>`
    )
    .join("\n");

  const css = `
.float{animation:float 4.5s ease-in-out infinite alternate}
@keyframes float{to{transform:translateY(-4px)}}
.ring{transform-box:fill-box;transform-origin:center;animation:ring 3.2s ease-out infinite}
@keyframes ring{from{transform:scale(1);opacity:.55}to{transform:scale(2);opacity:0}}
.orbit{transform-box:fill-box;transform-origin:center;animation:spin 80s linear infinite}
@keyframes spin{to{transform:rotate(360deg)}}
.b1{animation:d1 16s ease-in-out infinite alternate}.b2{animation:d2 19s ease-in-out infinite alternate}.b3{animation:d1 23s ease-in-out infinite alternate-reverse}
@keyframes d1{to{transform:translate(-60px,40px)}}@keyframes d2{to{transform:translate(50px,-50px)}}`;

  const defs = `${clipPanel(W, H)}
<linearGradient id="bgG" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#0b1222"/><stop offset="1" stop-color="#121c36"/></linearGradient>
<pattern id="dots" width="22" height="22" patternUnits="userSpaceOnUse"><circle cx="1.5" cy="1.5" r="1" fill="#94a3b8" opacity=".22"/></pattern>
<radialGradient id="dotFade" cx=".78" cy=".5" r=".55"><stop offset="0" stop-color="#fff"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>
<mask id="dotMask"><rect width="${W}" height="${H}" fill="url(#dotFade)"/></mask>
<filter id="blur" x="-60%" y="-60%" width="220%" height="220%"><feGaussianBlur stdDeviation="45"/></filter>
<linearGradient id="nameG" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="420" y2="0">
<stop offset="0" stop-color="#f8fafc"/><stop offset=".42" stop-color="#f8fafc"/><stop offset=".5" stop-color="#93c5fd"/><stop offset=".58" stop-color="#f8fafc"/><stop offset="1" stop-color="#f8fafc"/>
<animateTransform attributeName="gradientTransform" type="translate" values="-460 0;-460 0;700 0" keyTimes="0;.55;1" dur="7s" repeatCount="indefinite"/></linearGradient>
<linearGradient id="hubG" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#2563eb"/><stop offset="1" stop-color="#7c3aed"/></linearGradient>
<linearGradient id="wipeG" x1="0" x2="1"><stop offset=".86" stop-color="#fff"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>
<mask id="wipe" maskUnits="userSpaceOnUse" x="0" y="0" width="${W}" height="${H}"><rect x="40" y="164" width="720" height="40" fill="url(#wipeG)"><animate attributeName="x" values="-720;-720;40" keyTimes="0;.3;1" dur="2.2s" fill="freeze"/></rect></mask>`;

  const body = `<rect x="${P + 0.5}" y="${P + 0.5}" width="${W - 2 * P - 1}" height="${H - 2 * P - 1}" rx="14" fill="url(#bgG)" stroke="${T.border}"/>
<g clip-path="url(#clip)">
<g filter="url(#blur)"><circle class="b1" cx="700" cy="40" r="120" fill="${C.blue}" opacity=".26"/><circle class="b2" cx="860" cy="290" r="115" fill="${C.violet}" opacity=".22"/><circle class="b3" cx="380" cy="330" r="140" fill="${C.aqua}" opacity=".08"/></g>
<rect width="${W}" height="${H}" fill="url(#dots)" mask="url(#dotMask)"/>
</g>
<text x="48" y="84" class="mono i2 rise" font-size="12" letter-spacing="2.4" ${delay(0.1)}>${esc(profile.eyebrow)}</text>
<text x="44" y="150" font-size="66" font-weight="800" letter-spacing="-1.5" fill="url(#nameG)" class="rise" ${delay(0.2)}>${esc(profile.name)}</text>
<text x="48" y="190" font-size="19" class="ib" mask="url(#wipe)">${esc(profile.tagline)}</text>
${chips}
<circle class="orbit" cx="${cx}" cy="${cy}" r="${R}" fill="none" stroke="${T.axis}" stroke-dasharray="2 7"/>
${spokes}
<circle class="ring motion" cx="${cx}" cy="${cy}" r="34" fill="none" stroke="#60a5fa"/>
<circle class="ring motion" cx="${cx}" cy="${cy}" r="34" fill="none" stroke="#a78bfa" style="animation-delay:1.6s"/>
<g class="pop" ${delay(0.3)}><circle cx="${cx}" cy="${cy}" r="34" fill="url(#hubG)"/>
<text x="${cx}" y="${cy + 8}" text-anchor="middle" font-size="22" font-weight="800" fill="#fff" letter-spacing="1">${esc(profile.initials)}</text></g>
${sats}`;

  return svg({
    w: W,
    h: H,
    title: `${profile.name}: ${profile.tagline}`,
    desc: "Animated banner. Roles: Chairman 80-1, Speaker 80-2, Deputy 79-2 of the CK Student Council, Editor of The Autonomist. A diagram links Chris to five projects: Tickets, Souvenir, Partners, CK App and The Autonomist.",
    css,
    defs,
    body,
  });
}

// ---------------------------------------------------------- link buttons ----
function linkButton(link) {
  const size = 12.5;
  const textW = measure(link.label, size, 600);
  const W = Math.ceil(36 + textW + 16), H = 36;
  const body = `<rect x=".5" y=".5" width="${W - 1}" height="${H - 1}" rx="${H / 2 - 0.5}" fill="${T.bg}" stroke="${T.border}"/>
${link.icon === "github" ? icon("github", 14, 10, 16, "#e2e8f0") : icon(link.icon, 13, 9, 18, "#e2e8f0", 1.7)}
<text x="${n1(36 + (W - 52 - textW) / 2)}" y="22.5" font-size="${size}" font-weight="600">${esc(link.label)}</text>`;
  return svg({ w: W, h: H, title: link.label, desc: `Link button: ${link.label}`, body });
}

// ------------------------------------------------------- terms timeline ----
function terms() {
  const W = 880, H = 272;
  const { axisStart, axisEnd, semesters, lanes, roles } = profile.terms;
  const x0 = 206, x1 = 846;
  const t0 = toDate(axisStart).getTime(), t1 = toDate(axisEnd).getTime() + dayMs;
  const X = (iso) => n1(x0 + ((Math.min(Math.max(toDate(iso).getTime(), t0), t1) - t0) / (t1 - t0)) * (x1 - x0));
  const bandTop = 84, bandH = 22, bottom = 236;
  const laneY = Object.fromEntries(lanes.map((l, i) => [l.id, 136 + i * 40]));
  const laneOf = Object.fromEntries(lanes.map((l) => [l.id, l]));

  const bands = semesters
    .map((s, i) => {
      const xs = X(s.start), xe = X(s.end);
      return `${i % 2 ? `<rect x="${xs}" y="${bandTop}" width="${n1(xe - xs)}" height="${bottom - bandTop}" fill="#94a3b8" opacity=".035"/>` : ""}
${xs > x0 ? `<line x1="${xs}" y1="${bandTop}" x2="${xs}" y2="${bottom}" stroke="${T.line}"/>` : ""}
<text x="${n1((xs + xe) / 2)}" y="${bandTop + 15}" text-anchor="middle" font-size="11" class="mono i2">${s.code}</text>`;
    })
    .join("\n");

  const laneRows = lanes
    .map(
      (l) => `<text x="30" y="${laneY[l.id] - 1}" font-size="13" font-weight="600">${esc(l.label)}</text>
<text x="30" y="${laneY[l.id] + 14}" font-size="11" class="i3">${esc(l.sub)}</text>
<rect x="${x0}" y="${laneY[l.id] - 12}" width="${x1 - x0}" height="24" rx="4" fill="#94a3b8" opacity=".045"/>`
    )
    .join("\n");

  const dated = roles.filter((r) => r.start);
  const bars = dated
    .map((r, i) => {
      const y = laneY[r.lane];
      const color = laneOf[r.lane].color;
      const xs = X(r.start) + 1, w = n1(X(r.end) - X(r.start) - 2);
      const label = measure(r.title, 12.5, 600) + 20 <= w ? `<text x="${n1(xs + 10)}" y="${y + 4.5}" font-size="12.5" font-weight="600" fill="${ON_FILL[color] || "#fff"}">${esc(r.title)}</text>` : "";
      return `<g class="gx" ${delay(0.25 + i * 0.55)}><rect x="${xs}" y="${y - 12}" width="${w}" height="24" rx="4" fill="${C[color]}"/>${label}</g>`;
    })
    .join("\n");

  // Hand-over connectors between consecutive terms in different lanes.
  const links = dated
    .slice(1)
    .map((r, i) => {
      const prev = dated[i];
      if (prev.lane === r.lane) return "";
      const x = X(r.start), ya = laneY[prev.lane], yb = laneY[r.lane];
      const down = yb > ya;
      const yA = down ? ya + 13 : ya - 13, yB = down ? yb - 13 : yb + 13;
      const d = `M${x - 7} ${yA}C${x - 7} ${n1((yA + yB) / 2)} ${x + 7} ${n1((yA + yB) / 2)} ${x + 7} ${yB}`;
      return `<path d="${d}" fill="none" stroke="${T.ink3}" stroke-width="1.5" stroke-linecap="round" stroke-dasharray="40" class="draw" style="--len:40;animation-delay:${n1(0.7 + i * 0.55)}s"/>`;
    })
    .join("\n");

  const xT = X(TODAY);
  const now = roles
    .filter((r) => !r.start)
    .map((r) => {
      const y = laneY[r.lane], color = C[laneOf[r.lane].color];
      return `<g class="fade" ${delay(1.8)}>
<circle class="ring motion" cx="${xT}" cy="${y}" r="5" fill="none" stroke="${color}"/>
<circle cx="${xT}" cy="${y}" r="5" fill="${color}" stroke="${T.bg}" stroke-width="2"/>
<text x="${n1(xT - 14)}" y="${y + 4.5}" text-anchor="end" font-size="12.5" font-weight="600">${esc(r.title)} (current)</text></g>`;
    })
    .join("");

  const yearTicks = ["2025-02-01", "2026-01-01"]
    .map((d) => `<line x1="${X(d)}" y1="${bottom}" x2="${X(d)}" y2="${bottom + 6}" stroke="${T.axis}"/><text x="${X(d) + 4}" y="${bottom + 18}" font-size="11" class="mono i3">${d.slice(0, 4)}</text>`)
    .join("");

  const css = `.ring{transform-box:fill-box;transform-origin:center;animation:ring 2.4s ease-out infinite}@keyframes ring{from{transform:scale(1);opacity:.8}to{transform:scale(3);opacity:0}}`;
  const body = `${panel(W, H)}
<text x="30" y="42" font-size="17" font-weight="650">Terms in office</text>
<text x="30" y="63" font-size="12.5" class="i2">CK Student Council, by semester · term -1 runs Aug–Jan, term -2 runs Feb–Jul</text>
${bands}
${laneRows}
${bars}
${links}
<line x1="${xT}" y1="${bandTop - 2}" x2="${xT}" y2="${bottom}" stroke="#475569"/>
<text x="${xT}" y="${bandTop - 7}" text-anchor="middle" font-size="10.5" class="mono i3">today</text>
${now}
${yearTicks}`;

  const desc = roles.map((r) => `${r.title}, ${laneOf[r.lane].label}, ${r.start ? `term ${r.term} (${prettyDate(r.start)} to ${prettyDate(isoOf(new Date(toDate(r.end).getTime() - dayMs)))})` : "current"}`).join("; ");
  return svg({ w: W, h: H, title: "Terms in office", desc, css, body });
}

// ---------------------------------------------- chairman's documents ----
function chairman() {
  const W = 880, H = 316;
  const { types, months, period, term } = profile.chairmanDocuments;
  const totals = months.map((m) => types.reduce((s, t) => s + m[t.id], 0));
  const byType = types.map((t) => months.reduce((s, m) => s + m[t.id], 0));
  const total = totals.reduce((a, b) => a + b, 0);

  // left: hero figure and legend
  const legend = types
    .map(
      (t, i) => `<g class="rise" ${delay(0.5 + i * 0.1)}><rect x="30" y="${190 + i * 24}" width="11" height="11" rx="2.5" fill="${C[t.color]}"/>
<text x="50" y="${200 + i * 24}" font-size="13" class="ib">${esc(t.label)}</text>
<text x="318" y="${200 + i * 24}" text-anchor="end" font-size="13" font-weight="600" style="font-variant-numeric:tabular-nums">${byType[i]}</text></g>`
    )
    .join("\n");

  // right: stacked columns by month
  const px0 = 400, px1 = 846, base = 248, top = 98;
  const yMax = Math.ceil(Math.max(...totals) / 5) * 5 + (Math.max(...totals) % 5 === 0 ? 5 : 0);
  const k = (base - top) / yMax;
  const grid = [];
  for (let v = 0; v <= yMax; v += 5) {
    const y = n1(base - v * k);
    grid.push(`<line x1="${px0}" y1="${y}" x2="${px1}" y2="${y}" stroke="${v ? T.line : T.axis}"/><text x="${px0 - 8}" y="${y + 4}" text-anchor="end" font-size="11" class="mono i3">${v}</text>`);
  }
  const band = (px1 - px0) / months.length, bw = 24, gap = 2;
  const cols = months
    .map((m, i) => {
      const x = n1(px0 + band * i + band / 2 - bw / 2);
      let y = base;
      const nonzero = types.filter((t) => m[t.id] > 0);
      const segs = nonzero
        .map((t, j) => {
          const h = m[t.id] * k;
          const yTop = y - h;
          const isTop = j === nonzero.length - 1;
          const hh = n1(h - (isTop ? 0 : gap));
          const yy = n1(isTop ? yTop : yTop + gap);
          y = yTop;
          if (isTop) {
            const r = Math.min(4, hh);
            return `<path d="M${x} ${n1(yy + hh)}V${n1(yy + r)}Q${x} ${yy} ${x + r} ${yy}H${x + bw - r}Q${x + bw} ${yy} ${x + bw} ${n1(yy + r)}V${n1(yy + hh)}Z" fill="${C[t.color]}"/>`;
          }
          return `<rect x="${x}" y="${yy}" width="${bw}" height="${hh}" fill="${C[t.color]}"/>`;
        })
        .join("");
      const cx = n1(x + bw / 2);
      return `<g class="gy" ${delay(0.35 + i * 0.12)}>${segs}</g>
<text x="${cx}" y="${n1(base - totals[i] * k - 8)}" text-anchor="middle" font-size="12" font-weight="600" class="fade" ${delay(1.1 + i * 0.12)}>${totals[i]}</text>
<text x="${cx}" y="${base + 19}" text-anchor="middle" font-size="12" class="i2">${m.label}</text>
${i === 0 || months[i - 1].year !== m.year ? `<text x="${cx}" y="${base + 35}" text-anchor="middle" font-size="11" class="mono i3">${m.year}</text>` : ""}`;
    })
    .join("\n");

  const body = `${panel(W, H)}
<text x="30" y="42" font-size="17" font-weight="650">Official documents issued as Chairman</text>
<text x="30" y="63" font-size="12.5" class="i2">Term ${term} · ${period} · by month and type</text>
<text x="28" y="146" font-size="60" font-weight="700" letter-spacing="-1" class="rise" ${delay(0.2)}>${total}</text>
<text x="30" y="170" font-size="13" class="i2 rise" ${delay(0.3)}>documents signed and published</text>
${legend}
<text x="30" y="${H - 20}" font-size="11.5" class="i3">Source: public records on law.cksc.tw</text>
${grid.join("\n")}
${cols}`;

  const desc = `${total} documents in term ${term} (${period}). By type: ${types.map((t, i) => `${t.label} ${byType[i]}`).join(", ")}. By month: ${months.map((m, i) => `${m.label} ${m.year} ${totals[i]}`).join(", ")}.`;
  return svg({ w: W, h: H, title: `Official documents issued as Chairman, term ${term}`, desc, body });
}

// --------------------------------------------------------------- activity ----
function activity() {
  const W = 880, H = 318;
  const a = github.activity;
  const start = toDate(a.start);
  const days = a.counts.map((count, i) => ({ date: isoOf(new Date(start.getTime() + i * dayMs)), count }));
  const total = days.reduce((s, d) => s + d.count, 0);

  // streaks (a quiet today does not break the current streak yet)
  let longest = 0, run = 0;
  for (const d of days) {
    run = d.count > 0 ? run + 1 : 0;
    longest = Math.max(longest, run);
  }
  let current = 0;
  for (let i = days.length - 1; i >= 0; i--) {
    if (days[i].count > 0) current++;
    else if (i === days.length - 1) continue;
    else break;
  }
  const busiest = days.reduce((b, d) => (d.count > b.count ? d : b), days[0]);

  // levels from quartiles of active days, as GitHub does
  const active = days.map((d) => d.count).filter((c) => c > 0).sort((x, y) => x - y);
  const q = (p) => active[Math.min(active.length - 1, Math.floor(p * active.length))] || 1;
  const cuts = [q(0.25), q(0.5), q(0.75)];
  const level = (c) => (c === 0 ? 0 : c <= cuts[0] ? 1 : c <= cuts[1] ? 2 : c <= cuts[2] ? 3 : 4);

  const isCommits = a.source === "commits";
  const unit = isCommits ? "commits" : "contributions";
  const tiles = [
    { label: isCommits ? "Commits" : "Contributions", value: fmt(total), sub: "" },
    { label: "Current streak", value: String(current), sub: current === 1 ? "day" : "days" },
    { label: "Longest streak", value: String(longest), sub: longest === 1 ? "day" : "days" },
    { label: "Busiest day", value: String(busiest.count), sub: `on ${prettyDate(busiest.date).replace(/, \d+$/, "")}` },
  ];
  const tw = (850 - 30) / tiles.length;
  const tileSvg = tiles
    .map(
      (t, i) => `<g class="rise" ${delay(0.15 + i * 0.08)}>${i ? `<line x1="${n1(30 + tw * i - 14)}" y1="86" x2="${n1(30 + tw * i - 14)}" y2="134" stroke="${T.line}"/>` : ""}
<text x="${n1(30 + tw * i)}" y="100" font-size="12" class="i2">${t.label}</text>
<text x="${n1(30 + tw * i)}" y="130" font-size="27" font-weight="650">${t.value}<tspan font-size="13" font-weight="400" class="i2" dx="6">${esc(t.sub)}</tspan></text></g>`
    )
    .join("\n");

  // heatmap
  const gx0 = 66, gy0 = 178, step = 14.7, cell = 11.4;
  const weeks = Math.ceil(days.length / 7);
  const cells = [];
  const monthLabels = [];
  let lastLabelX = -100;
  for (let i = 0; i < days.length; i++) {
    const col = Math.floor(i / 7), row = toDate(days[i].date).getUTCDay();
    const x = n1(gx0 + col * step), y = n1(gy0 + row * step);
    const lv = level(days[i].count);
    const isToday = i === days.length - 1;
    cells.push(`<rect x="${x}" y="${y}" width="${cell}" height="${cell}" rx="2.5" fill="${RAMP[lv]}" class="c" ${delay(0.3 + col * 0.018)}/>`);
    if (isToday) cells.push(`<rect x="${n1(x - 2)}" y="${n1(y - 2)}" width="${cell + 4}" height="${cell + 4}" rx="4" fill="none" stroke="#e2e8f0" stroke-width="1.2" class="blink motion"/>`);
    const d = toDate(days[i].date);
    if (row === 0 && d.getUTCDate() <= 7 && x - lastLabelX > 30) {
      monthLabels.push(`<text x="${x}" y="${gy0 - 8}" font-size="11" class="i2">${MONTHS[d.getUTCMonth()]}</text>`);
      lastLabelX = x;
    }
  }
  const dayLabels = [
    [1, "Mon"],
    [3, "Wed"],
    [5, "Fri"],
  ]
    .map(([r, l]) => `<text x="${gx0 - 8}" y="${n1(gy0 + r * step + 9)}" text-anchor="end" font-size="10" class="mono i3">${l}</text>`)
    .join("");
  const gridRight = n1(gx0 + (weeks - 1) * step + cell);
  const legendX = gridRight - (5 * step + 34);
  const legend = `<text x="${n1(legendX - 6)}" y="${H - 21}" text-anchor="end" font-size="11" class="i3">Less</text>
${RAMP.map((c, i) => `<rect x="${n1(legendX + i * step)}" y="${H - 31}" width="${cell}" height="${cell}" rx="2.5" fill="${c}"/>`).join("")}
<text x="${n1(legendX + 5 * step + 4)}" y="${H - 21}" font-size="11" class="i3">More</text>`;

  const css = `.c{transform-box:fill-box;transform-origin:center;animation:pop .5s cubic-bezier(.2,.7,.3,1.4) both}
.blink{animation:blink 2s ease-in-out 2s infinite}@keyframes blink{50%{opacity:.15}}`;
  const firstDay = days[0].date, lastDay = days[days.length - 1].date;
  const body = `${panel(W, H)}
<text x="30" y="42" font-size="17" font-weight="650">${esc(a.label || "Contributions in the last year")}</text>
<text x="30" y="63" font-size="12.5" class="i2">@${esc(github.login)} · ${prettyDate(firstDay)} – ${prettyDate(lastDay)} · ${unit} per day</text>
${tileSvg}
${monthLabels.join("")}
${dayLabels}
${cells.join("\n")}
<text x="30" y="${H - 21}" font-size="11.5" class="i3">Source: ${esc(a.note || "GitHub contribution calendar")} · updated ${prettyDate(TODAY)}</text>
${legend}`;

  const desc = `${fmt(total)} ${unit} from ${prettyDate(firstDay)} to ${prettyDate(lastDay)}. Current streak ${current} days, longest streak ${longest} days, busiest day ${prettyDate(busiest.date)} with ${busiest.count}.`;
  return svg({ w: W, h: H, title: a.label || "Contributions in the last year", desc, css, body });
}

// -------------------------------------------------------------- languages ----
function languages() {
  const W = 880, H = 172;
  const L = github.languages;
  // Three named languages keep fixed colours (validated all-pairs); the rest fold into Other.
  const NAMED = { TypeScript: "blue", JavaScript: "orange", Vue: "aqua" };
  const sum = Object.values(L.bytes).reduce((a, b) => a + b, 0);
  const named = Object.entries(L.bytes)
    .filter(([k]) => NAMED[k])
    .sort((a, b) => b[1] - a[1])
    .map(([name, v]) => ({ name, v, color: C[NAMED[name]] }));
  const rest = Object.entries(L.bytes).filter(([k]) => !NAMED[k]).sort((a, b) => b[1] - a[1]);
  const restSum = rest.reduce((s, [, v]) => s + v, 0);
  const parts = [...named];
  if (restSum > 0) parts.push({ name: "Other", v: restSum, color: "#64748b", detail: rest.slice(0, 4).map(([k]) => k).join(", ") });

  const bx0 = 30, bx1 = 850, gap = 2, by = 88, bh = 28;
  const avail = bx1 - bx0 - gap * (parts.length - 1);
  let x = bx0;
  const pct = (v) => Math.round((v / sum) * 100);
  const segs = parts.map((p, i) => {
    const w = n1((p.v / sum) * avail);
    const label = `${pct(p.v)}%`;
    const fits = measure(label, 12.5, 600) + 16 <= w;
    p.printed = fits;
    const s = `<g class="gx" ${delay(0.3 + i * 0.18)}><rect x="${n1(x)}" y="${by}" width="${w}" height="${bh}" rx="4" fill="${p.color}"/>${fits ? `<text x="${n1(x + 9)}" y="${by + 18.5}" font-size="12.5" font-weight="600" fill="#fff">${label}</text>` : ""}</g>`;
    x += w + gap;
    return s;
  });
  let lx = 30;
  const legend = parts
    .map((p, i) => {
      const text = `${p.name}${p.detail ? ` (${p.detail})` : ""}${p.printed ? "" : ` ${pct(p.v)}%`}`;
      const g = `<g class="fade" ${delay(0.9 + i * 0.1)}><rect x="${lx}" y="${by + bh + 22}" width="11" height="11" rx="2.5" fill="${p.color}"/><text x="${lx + 18}" y="${by + bh + 32}" font-size="12.5" class="ib">${esc(text)}</text></g>`;
      lx += 18 + measure(text, 12.5) + 26;
      return g;
    })
    .join("\n");

  const isLinguist = L.source === "linguist";
  const body = `${panel(W, H)}
<text x="30" y="42" font-size="17" font-weight="650">Languages across these projects</text>
<text x="30" y="63" font-size="12.5" class="i2">${isLinguist ? "Share of code by GitHub linguist" : "Share of source code"} · ${esc(L.note || `${L.repos.length} repositories`)}</text>
${segs.join("\n")}
${legend}`;
  const desc = parts.map((p) => `${p.name}${p.detail ? ` (${p.detail})` : ""} ${pct(p.v)}%`).join(", ");
  return svg({ w: W, h: H, title: "Languages across these projects", desc, body });
}

// ----------------------------------------------------------- project art ----
function qrModules(seed) {
  const n = 21;
  let s = seed;
  const rnd = () => ((s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
  const m = [];
  const finder = (r, c) => {
    for (const [fr, fc] of [[0, 0], [0, n - 7], [n - 7, 0]]) {
      const rr = r - fr, cc = c - fc;
      if (rr >= -1 && rr <= 7 && cc >= -1 && cc <= 7) {
        if (rr < 0 || rr > 6 || cc < 0 || cc > 6) return 0;
        return rr === 0 || rr === 6 || cc === 0 || cc === 6 || (rr >= 2 && rr <= 4 && cc >= 2 && cc <= 4) ? 1 : 0;
      }
    }
    return -1;
  };
  for (let r = 0; r < n; r++)
    for (let c = 0; c < n; c++) {
      const f = finder(r, c);
      const on = f === -1 ? (r === 6 || c === 6 ? (r + c) % 2 === 0 : rnd() > 0.52) : f === 1;
      if (on) m.push([r, c]);
    }
  return m;
}

function ticketArt() {
  // ticket body with notches at the stub perforation
  const tx = 516, ty = 74, tw = 316, th = 136, stub = 118, nr = 9;
  const sx = tx + stub;
  const d = `M${tx + 12} ${ty}H${sx - nr}A${nr} ${nr} 0 0 0 ${sx + nr} ${ty}H${tx + tw - 12}Q${tx + tw} ${ty} ${tx + tw} ${ty + 12}V${ty + th - 12}Q${tx + tw} ${ty + th} ${tx + tw - 12} ${ty + th}H${sx + nr}A${nr} ${nr} 0 0 0 ${sx - nr} ${ty + th}H${tx + 12}Q${tx} ${ty + th} ${tx} ${ty + th - 12}V${ty + 12}Q${tx} ${ty} ${tx + 12} ${ty}Z`;
  const mod = 4.6, qx = sx + 42, qy = ty + (th - 21 * mod) / 2;
  const qr = qrModules(731)
    .map(([r, c]) => `<rect x="${n1(qx + c * mod)}" y="${n1(qy + r * mod)}" width="${mod - 0.6}" height="${mod - 0.6}" rx=".9"/>`)
    .join("");
  const q = 21 * mod, b = 8, L = 14;
  const bx0 = qx - b, by0 = qy - b, bx1 = qx + q + b, by1 = qy + q + b;
  const brackets = `M${bx0} ${by0 + L}V${by0}H${bx0 + L}M${bx1 - L} ${by0}H${bx1}V${by0 + L}M${bx1} ${by1 - L}V${by1}H${bx1 - L}M${bx0 + L} ${by1}H${bx0}V${by1 - L}`;
  const bars = [3, 1, 2, 1, 3, 2, 1, 1, 3, 1, 2, 2, 1, 3]
    .map((w, i, arr) => {
      const x = tx + 18 + arr.slice(0, i).reduce((s, v) => s + v + 2, 0);
      return `<rect x="${x}" y="${ty + th - 34}" width="${w}" height="16" fill="#64748b"/>`;
    })
    .join("");
  return `<g class="tfloat">
<path d="${d}" fill="url(#ticketG)" stroke="#334155"/>
<line x1="${sx}" y1="${ty + nr + 4}" x2="${sx}" y2="${ty + th - nr - 4}" stroke="#334155" stroke-dasharray="3 4"/>
<rect x="${tx}" y="${ty + 18}" width="3" height="${th - 36}" rx="1.5" fill="${C.blue}"/>
<text x="${tx + 18}" y="${ty + 30}" font-size="9.5" letter-spacing="1.6" class="mono i2">CK PARTY</text>
<text x="${tx + 18}" y="${ty + 43}" font-size="9.5" letter-spacing="1.6" class="mono i2">NIGHT</text>
<text x="${tx + 18}" y="${ty + 72}" font-size="16" font-weight="700">ADMIT</text>
<text x="${tx + 18}" y="${ty + 91}" font-size="16" font-weight="700">ONE</text>
${bars}
<g fill="#e2e8f0">${qr}</g>
<path d="${brackets}" fill="none" stroke="${TINT.blue}" stroke-width="2.2" stroke-linecap="round"/>
<g class="scan motion"><rect x="${bx0 + 2}" y="${qy - 2}" width="${bx1 - bx0 - 4}" height="14" fill="url(#laserG)"/><rect x="${bx0 + 2}" y="${qy + 11}" width="${bx1 - bx0 - 4}" height="2" rx="1" fill="#93c5fd"/></g>
</g>
<g class="ok"><rect x="${tx + tw - 112}" y="${ty - 40}" width="112" height="28" rx="14" fill="${GOOD.fill}" stroke="${GOOD.stroke}"/>
${icon("check", tx + tw - 102, ty - 34, 16, GOOD.ink, 2.2)}
<text x="${tx + tw - 80}" y="${ty - 21.5}" font-size="12.5" font-weight="600">Checked in</text></g>`;
}

const ART_CSS = {
  tickets: `.tfloat{animation:tf 6s ease-in-out infinite alternate}@keyframes tf{to{transform:translateY(-5px)}}
.scan{animation:scan 2.4s ease-in-out infinite alternate}@keyframes scan{to{transform:translateY(84px)}}
.ok{animation:ok 4.8s ease infinite}@keyframes ok{0%,40%{opacity:0;transform:translateY(6px)}50%,88%{opacity:1;transform:none}100%{opacity:0}}`,
  souvenir: `.prog{animation:prog 5s ease-in-out infinite}
@keyframes prog{0%,10%{stroke-dashoffset:320}38%,45%{stroke-dashoffset:160}72%,92%{stroke-dashoffset:0}100%{stroke-dashoffset:0;opacity:0}}
.n2{animation:n2 5s infinite}.n3{animation:n3 5s infinite}
@keyframes n2{0%,37%{fill:${T.bg}}39%,95%{fill:${C.orange}}100%{fill:${T.bg}}}
@keyframes n3{0%,71%{fill:${T.bg}}73%,95%{fill:${C.orange}}100%{fill:${T.bg}}}
.k2{animation:k2 5s infinite}.k3{animation:k3 5s infinite}
@keyframes k2{0%,37%{opacity:0}39%,95%{opacity:1}100%{opacity:0}}
@keyframes k3{0%,71%{opacity:0}73%,95%{opacity:1}100%{opacity:0}}`,
  promo: `.route{animation:march 1.6s linear infinite}@keyframes march{to{stroke-dashoffset:-20}}
.drop{animation:drop .7s cubic-bezier(.3,.7,.4,1.4) both}@keyframes drop{from{opacity:0;transform:translateY(-16px)}}
.bob{animation:bob 2.8s ease-in-out infinite alternate}@keyframes bob{to{transform:translateY(-3px)}}`,
  ckapp: `.nt{animation:nt 6.5s cubic-bezier(.2,.7,.2,1) infinite both}
@keyframes nt{0%{opacity:0;transform:translateX(36px)}10%,84%{opacity:1;transform:none}94%,100%{opacity:0;transform:none}}`,
  autonomist: `.ln{transform-box:fill-box;transform-origin:0 50%;animation:ln 6s ease infinite both}
@keyframes ln{0%{transform:scaleX(0)}14%,88%{transform:none}100%{transform:none;opacity:0}}
.vote{animation:vote 3.2s ease-in-out infinite}@keyframes vote{0%,15%{transform:translateY(-16px);opacity:0}30%{opacity:1}60%,100%{transform:translateY(6px);opacity:0}}`,
};

function souvenirArt(y0) {
  const xs = [64, 220, 376], y = y0 + 18;
  const steps = ["Ordered", "Paid", "Picked up"];
  const nodes = xs
    .map(
      (x, i) => `<circle cx="${x}" cy="${y}" r="10" fill="${C.orange}" stroke="${C.orange}" stroke-width="2"${i ? ` class="n${i + 1}"` : ""}/>
<g${i ? ` class="k${i + 1}"` : ""}>${icon("check", x - 6, y - 6, 12, "#fff", 2.2)}</g>
<text x="${x}" y="${y + 30}" text-anchor="middle" font-size="11.5" class="i2">${steps[i]}</text>`
    )
    .join("\n");
  return `<line x1="${xs[0]}" y1="${y}" x2="${xs[2]}" y2="${y}" stroke="${T.line}" stroke-width="3" stroke-linecap="round"/>
<line x1="${xs[0]}" y1="${y}" x2="${xs[2]}" y2="${y}" stroke="${C.orange}" stroke-width="3" stroke-linecap="round" stroke-dasharray="320" class="prog"/>
${nodes}`;
}

function promoArt(y0) {
  const pins = [
    { x: 70, y: y0 + 34, label: "Ximen" },
    { x: 214, y: y0 + 20, label: "Taipei Main Station" },
    { x: 352, y: y0 + 36, label: "CK · TFG" },
  ];
  const streets = [
    `M28 ${y0 + 6}L412 ${y0 + 2}`,
    `M28 ${y0 + 50}L412 ${y0 + 44}`,
    `M120 ${y0 - 8}L140 ${y0 + 62}`,
    `M290 ${y0 - 8}L276 ${y0 + 62}`,
  ]
    .map((d) => `<path d="${d}" stroke="#18233a" stroke-width="4" stroke-linecap="round"/>`)
    .join("");
  const hy = (p) => p.y - 14.5;
  const route = `M${pins[0].x} ${hy(pins[0])}C${pins[0].x + 50} ${hy(pins[0]) - 26} ${pins[1].x - 60} ${hy(pins[1]) - 12} ${pins[1].x} ${hy(pins[1])}S${pins[2].x - 50} ${hy(pins[2]) - 26} ${pins[2].x} ${hy(pins[2])}`;
  const pinSvg = pins
    .map(
      (p, i) => `<g class="drop" ${delay(0.4 + i * 0.25)}><g class="bob" style="animation-delay:-${i * 0.9}s">
<path d="M${p.x} ${p.y}c-5-6.5-8.5-10.5-8.5-14.5a8.5 8.5 0 0 1 17 0c0 4-3.5 8-8.5 14.5z" fill="${C.aqua}" stroke="${T.bg}" stroke-width="2"/>
<circle cx="${p.x}" cy="${p.y - 14.5}" r="3" fill="${T.bg}"/></g>
<text x="${p.x}" y="${p.y + 16}" text-anchor="middle" font-size="11.5" class="i2" stroke="${T.bg}" stroke-width="4" stroke-linejoin="round" paint-order="stroke">${p.label}</text></g>`
    )
    .join("\n");
  return `${streets}<path d="${route}" fill="none" stroke="${TINT.aqua}" stroke-width="1.6" stroke-dasharray="6 4" opacity=".75" class="route"/>${pinSvg}`;
}

function ckappArt(y0) {
  const cards = [
    { icon: "bell", title: "New announcement posted", meta: "now" },
    { icon: "clock", title: "Notification scheduled", meta: "07:30" },
  ];
  return cards
    .map((c, i) => {
      const x = 40, y = y0 + i * 30, w = 360, h = 26;
      return `<g class="nt" ${delay(0.3 + i * 0.7)}><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="8" fill="#131d33" stroke="${T.border}"/>
<rect x="${x + 6}" y="${y + 5}" width="16" height="16" rx="4.5" fill="url(#appG)"/>
${icon(c.icon, x + 8.5, y + 7.5, 11, "#fff", 1.6)}
<text x="${x + 32}" y="${y + 17}" font-size="12" font-weight="500">${c.title}</text>
<text x="${x + w - 10}" y="${y + 17}" text-anchor="end" font-size="10.5" class="mono i3">${c.meta}</text></g>`;
    })
    .join("\n");
}

function autonomistArt(y0) {
  const cols = [28, 118, 208];
  const lines = [];
  cols.forEach((cx, ci) => {
    for (let r = 0; r < 4; r++) {
      const w = r === 3 ? 46 : 80 - ((ci * 7 + r * 13) % 18);
      lines.push(`<rect x="${cx}" y="${y0 + 22 + r * 10}" width="${w}" height="4" rx="2" fill="#3b4a63" class="ln" ${delay(0.3 + ci * 0.25 + r * 0.08)}/>`);
    }
  });
  const bx = 336, by = y0 + 14;
  return `<text x="28" y="${y0 + 8}" font-size="12.5" font-weight="700" letter-spacing="2.2" font-family="Georgia, 'Times New Roman', serif" fill="#e2e8f0">THE AUTONOMIST</text>
<line x1="28" y1="${y0 + 14}" x2="294" y2="${y0 + 14}" stroke="#475569"/>
${lines.join("")}
<g><rect x="${bx + 8}" y="${by - 12}" width="40" height="24" rx="2" fill="#e2e8f0" class="vote motion"/>
${icon("check", bx + 18, by - 10, 18, C.violet, 2.6).replace("<g ", '<g class="vote motion" ')}
<rect x="${bx}" y="${by + 6}" width="56" height="34" rx="4" fill="#1e293b" stroke="#475569"/>
<rect x="${bx + 12}" y="${by + 5}" width="32" height="3" rx="1.5" fill="${T.bg}"/>
<text x="${bx + 28}" y="${by + 28}" text-anchor="middle" font-size="9.5" letter-spacing="1" class="mono i2">POLL</text></g>`;
}

// --------------------------------------------------------- project cards ----
function projectFull(p) {
  const W = 880, H = 262;
  const accent = C[p.accent];
  const desc = wrap(p.description, 14, 420);
  const descSvg = desc.map((l, i) => `<text x="34" y="${142 + i * 21}" font-size="14" class="ib">${esc(l)}</text>`).join("\n");
  const chipsY = 142 + desc.length * 21 + 4;
  let x = 34;
  const chips = (p.chips || [])
    .map((c, i) => {
      const w = Math.ceil(measure(c, 12, 500) + 22);
      const g = `<g class="rise" ${delay(0.6 + i * 0.08)}><rect x="${x}" y="${chipsY}" width="${w}" height="24" rx="12" fill="#131d33" stroke="${T.border}"/><text x="${x + 11}" y="${chipsY + 16}" font-size="12" font-weight="500" class="ib">${esc(c)}</text></g>`;
      x += w + 7;
      return g;
    })
    .join("");
  const defs = `${clipPanel(W, H)}
<radialGradient id="glow" cx=".85" cy=".1" r=".6"><stop offset="0" stop-color="${accent}" stop-opacity=".2"/><stop offset="1" stop-color="${accent}" stop-opacity="0"/></radialGradient>
<linearGradient id="ticketG" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#1e293b"/><stop offset="1" stop-color="#162036"/></linearGradient>
<linearGradient id="laserG" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#60a5fa" stop-opacity="0"/><stop offset="1" stop-color="#60a5fa" stop-opacity=".35"/></linearGradient>`;
  const body = `${panel(W, H, `<rect x="${P}" y="${P}" width="${W - 2 * P}" height="${H - 2 * P}" rx="14" fill="url(#glow)"/>`)}
<text x="34" y="48" font-size="11" letter-spacing="2" class="mono i3 rise">${esc(p.group.toUpperCase())}</text>
<text x="34" y="86" font-size="27" font-weight="700" class="rise" ${delay(0.1)}>${esc(p.title)}</text>
<text x="34" y="112" font-size="14" class="i2 rise" ${delay(0.2)}>${esc(p.zh)}</text>
<g class="rise" ${delay(0.35)}>${descSvg}</g>
${chips}
<text x="34" y="${H - 30}" font-size="12.5" class="mono i2">${esc(p.url.replace(/^https:\/\//, "").replace(/\/$/, ""))} ↗</text>
${ticketArt()}`;
  return svg({
    w: W,
    h: H,
    title: `${p.title} (${p.zh})`,
    desc: `${p.description} ${p.url}`,
    css: ART_CSS[p.id] || "",
    defs,
    body,
  });
}

function projectHalf(p, art) {
  const W = 440, H = 268;
  const accent = C[p.accent], tint = TINT[p.accent];
  let size = 13.5;
  let desc = wrap(p.description, size, 384);
  if (desc.length > 3) {
    size = 12.8;
    desc = wrap(p.description, size, 384);
  }
  const descSvg = desc.map((l, i) => `<text x="28" y="${102 + i * 19}" font-size="${size}" class="ib">${esc(l)}</text>`).join("\n");
  const iconName = { souvenir: "bag", promo: "pin", ckapp: "phone", autonomist: "paper" }[p.id];
  const url = p.url.replace(/^https:\/\//, "").replace(/\/$/, "");
  const defs = `<radialGradient id="glow" cx="1" cy="0" r=".9"><stop offset="0" stop-color="${accent}" stop-opacity=".18"/><stop offset="1" stop-color="${accent}" stop-opacity="0"/></radialGradient>
<linearGradient id="appG" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#2563eb"/><stop offset="1" stop-color="#7c3aed"/></linearGradient>`;
  const body = `${panel(W, H, `<rect x="${P}" y="${P}" width="${W - 2 * P}" height="${H - 2 * P}" rx="14" fill="url(#glow)"/>`)}
<g class="pop"><rect x="28" y="28" width="40" height="40" rx="11" fill="${accent}" fill-opacity=".14" stroke="${accent}" stroke-opacity=".45"/>
${icon(iconName, 37, 37, 22, tint, 1.7)}</g>
<text x="82" y="46" font-size="18" font-weight="700" class="rise" ${delay(0.1)}>${esc(p.title)}</text>
<text x="82" y="66" font-size="12.5" class="i2 rise" ${delay(0.15)}>${esc(p.zh)}</text>
<g class="rise" ${delay(0.25)}>${descSvg}</g>
${art(169)}
<text x="28" y="${H - 26}" font-size="12" class="mono i2">${esc(url)} ↗</text>
<text x="412" y="${H - 26}" text-anchor="end" font-size="12" class="i3">${esc(p.stack.join(" · "))}</text>`;
  return svg({ w: W, h: H, title: `${p.title} (${p.zh})`, desc: `${p.description} ${p.url}`, css: ART_CSS[p.id] || "", defs, body });
}

// ------------------------------------------------------------------ write ----
function write(rel, content) {
  const file = join(ROOT, rel);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, content);
  console.log(`${rel.padEnd(34)} ${(content.length / 1024).toFixed(1).padStart(6)} KB`);
}

write("assets/header.svg", header());
for (const l of profile.links) write(`assets/links/${l.id}.svg`, linkButton(l));
write("assets/terms.svg", terms());
write("assets/chairman.svg", chairman());
const ART = { souvenir: souvenirArt, promo: promoArt, ckapp: ckappArt, autonomist: autonomistArt };
for (const p of profile.projects) write(`assets/projects/${p.id}.svg`, ART[p.id] ? projectHalf(p, ART[p.id]) : projectFull(p));
write("assets/activity.svg", activity());
write("assets/languages.svg", languages());
