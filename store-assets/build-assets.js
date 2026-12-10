// Regenerate all Chrome Web Store assets (screenshots + promo tiles).
//   cd store-assets && npm install && npm run build
// Outputs PNG (+ SVG source) next to this file. Edit the DUMMY `D` data or
// the C palette to taste. Pure SVG -> PNG via sharp; no browser needed.
//
// Brand: dark developer/IDE theme — slate #0B1120 + "run green" #22C55E,
// matching the GitHub Pages site (docs/) and the welcome page.
const sharp = require('sharp');
const fs = require('fs');
const path = require('path');
const OUT = __dirname;
fs.mkdirSync(OUT, { recursive: true });

// ---- neutral DUMMY data (no real people / emails / companies) ----
const D = {
  prNum: '142',
  prTitle: 'Add retry logic to the data sync job',
  author: 'Alex Rivera',
  into: 'main',
  rev1: 'Sam Carter',
  rev2: 'Priya Patel',
  file1: '/src/config.json',
  file2: '/src/scheduler.py',
  md: 'pr-feedback-142.md',
  mailOld: 'oncall@example.com',
  mailNew: 'sre-team@example.com'
};

const C = {
  bg: '#0B1120', bg2: '#0F172A', deep: '#060B16',
  card: '#111A2E', card2: '#0D1526', line: '#22304A', line2: '#2E3F5E',
  ink: '#F8FAFC', sub: '#94A3B8', faint: '#64748B',
  green: '#22C55E', green2: '#4ADE80', greenbg: '#0F2418', greenline: '#1E5A38',
  red: '#F87171', redbg: '#291418',
  cyan: '#38BDF8', amber: '#FBBF24',
  pill: '#13251A', pillink: '#4ADE80',
  onGreen: '#04120A',
  codebg: '#0D1526', codeline: '#1D2A42'
};
const SANS = 'Helvetica, Arial, sans-serif';
const MONO = 'Menlo, Monaco, Courier New, monospace';
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

function defs() {
  return `<defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${C.bg2}"/><stop offset="1" stop-color="${C.deep}"/></linearGradient>
    <linearGradient id="ig" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#16233C"/><stop offset="1" stop-color="#0D1526"/></linearGradient>
    <radialGradient id="glow" cx="0.5" cy="0" r="1"><stop offset="0" stop-color="${C.green}" stop-opacity="0.14"/><stop offset="0.6" stop-color="${C.green}" stop-opacity="0"/></radialGradient>
  </defs>`;
}
function wrap(w, h, inner) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" font-family="${SANS}">${defs()}${inner}</svg>`;
}
// dark page background: gradient + green glow + faint grid
function page(w, h) {
  let s = `<rect width="${w}" height="${h}" fill="url(#bg)"/>`;
  s += `<rect width="${w}" height="${h}" fill="url(#glow)"/>`;
  for (let gx = 0; gx <= w; gx += 44) s += `<line x1="${gx}" y1="0" x2="${gx}" y2="${h}" stroke="#94A3B8" stroke-opacity="0.045"/>`;
  for (let gy = 0; gy <= h; gy += 44) s += `<line x1="0" y1="${gy}" x2="${w}" y2="${gy}" stroke="#94A3B8" stroke-opacity="0.045"/>`;
  return s;
}
function T(x, y, str, o = {}) {
  const { size = 20, weight = 400, fill = C.ink, mono = false, anchor = 'start', ls = 0, op = 1 } = o;
  return `<text x="${x}" y="${y}" font-family="${mono ? MONO : SANS}" font-size="${size}" font-weight="${weight}" fill="${fill}" text-anchor="${anchor}"${ls ? ` letter-spacing="${ls}"` : ''}${op !== 1 ? ` opacity="${op}"` : ''}>${esc(str)}</text>`;
}
function card(x, y, w, h, r = 16, fill = C.card, shadow = true) {
  let s = '';
  if (shadow) s += `<rect x="${x + 2}" y="${y + 10}" width="${w}" height="${h}" rx="${r}" fill="#000000" opacity="0.4"/>`;
  s += `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${fill}" stroke="${C.line}" stroke-width="1"/>`;
  return s;
}
// terminal-style titlebar for a card
function winbar(x, y, w, title) {
  let s = `<path d="M${x} ${y + 16} a16 16 0 0 1 16 -16 H${x + w - 16} a16 16 0 0 1 16 16 V${y + 40} H${x} Z" fill="${C.card2}"/>`;
  s += `<line x1="${x}" y1="${y + 40}" x2="${x + w}" y2="${y + 40}" stroke="${C.line}"/>`;
  [0, 1, 2].forEach(i => { s += `<circle cx="${x + 22 + i * 19}" cy="${y + 20}" r="5.5" fill="#2C3A52"/>`; });
  s += T(x + 82, y + 25, title, { size: 12.5, mono: true, fill: C.faint });
  return s;
}
// logo: comment bubble + terminal prompt, green on dark
function icon(x, y, size) {
  const s = size / 64;
  return `<g transform="translate(${x},${y}) scale(${s})">
    <rect x="1" y="1" width="62" height="62" rx="15" fill="url(#ig)" stroke="${C.line2}" stroke-width="1.5"/>
    <path d="M14 20 a6 6 0 0 1 6 -6 H44 a6 6 0 0 1 6 6 V38 a6 6 0 0 1 -6 6 H30 l-8 8 v-8 h-2 a6 6 0 0 1 -6 -6 Z" fill="none" stroke="${C.green}" stroke-width="3.2" stroke-linejoin="round"/>
    <path d="M23 24 l6 5 -6 5" fill="none" stroke="${C.green2}" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="M33 34 h9" stroke="${C.green2}" stroke-width="3.2" stroke-linecap="round"/>
  </g>`;
}
function downloadGlyph(x, y, s, color) {
  return `<g stroke="${color}" stroke-width="${s * 0.12}" fill="none" stroke-linecap="round" stroke-linejoin="round">
    <line x1="${x + s / 2}" y1="${y}" x2="${x + s / 2}" y2="${y + s * 0.62}"/>
    <path d="M${x + s * 0.26} ${y + s * 0.36} L${x + s / 2} ${y + s * 0.66} L${x + s * 0.74} ${y + s * 0.36}"/>
    <path d="M${x + s * 0.12} ${y + s * 0.9} H${x + s * 0.88}"/>
  </g>`;
}
function chevron(x, y, w, color) {
  return `<path d="M${x} ${y} L${x + w / 2} ${y + w * 0.5} L${x + w} ${y}" fill="none" stroke="${color}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>`;
}
function check(x, y, s, color = C.green) {
  const r = s / 2;
  return `<circle cx="${x + r}" cy="${y + r}" r="${r}" fill="${color}"/>
    <path d="M${x + r * 0.5} ${y + r} L${x + r * 0.85} ${y + r * 1.35} L${x + r * 1.5} ${y + r * 0.62}" fill="none" stroke="${C.onGreen}" stroke-width="${s * 0.13}" stroke-linecap="round" stroke-linejoin="round"/>`;
}
function arrow(x, y, w, h, color) {
  const p = [[x, y + h * 0.32], [x + w * 0.6, y + h * 0.32], [x + w * 0.6, y], [x + w, y + h * 0.5],
  [x + w * 0.6, y + h], [x + w * 0.6, y + h * 0.68], [x, y + h * 0.68]]
    .map(a => a.map(Math.round).join(',')).join(' ');
  return `<polygon points="${p}" fill="${color}"/>`;
}
function replyArrow(x, y, s, color) {
  return `<path d="M${x} ${y} v${s * 0.5} a${s * 0.18} ${s * 0.18} 0 0 0 ${s * 0.18} ${s * 0.18} H${x + s}" fill="none" stroke="${color}" stroke-width="${s * 0.13}" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="M${x + s * 0.72} ${y + s * 0.46} L${x + s} ${y + s * 0.68} L${x + s * 0.72} ${y + s * 0.9}" fill="none" stroke="${color}" stroke-width="${s * 0.13}" stroke-linecap="round" stroke-linejoin="round"/>`;
}
const EBW = 214, EBH = 42;
function exportButton(x, y, { highlight = false } = {}) {
  const w = EBW, h = EBH;
  let s = `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="8" fill="${C.green}"/>`;
  s += downloadGlyph(x + 15, y + h / 2 - 9, 18, C.onGreen);
  s += T(x + 42, y + h / 2 + 6, 'Export feedback', { size: 15, weight: 700, fill: C.onGreen });
  s += `<line x1="${x + w - 38}" y1="${y + 9}" x2="${x + w - 38}" y2="${y + h - 9}" stroke="${C.onGreen}" stroke-opacity="0.4"/>`;
  s += chevron(x + w - 27, y + h / 2 - 3, 12, C.onGreen);
  if (highlight) s += `<rect x="${x - 5}" y="${y - 5}" width="${w + 10}" height="${h + 10}" rx="11" fill="none" stroke="${C.green2}" stroke-width="2" stroke-opacity="0.6"/>`;
  return { svg: s, w, h };
}
function boltBtn(x, y, label, { primary = false, w = null } = {}) {
  const width = w || (label.length * 9 + 44);
  const h = 42;
  const fill = primary ? '#1E3A8A' : C.card;
  const stroke = primary ? '#2C4CB0' : C.line2;
  const tc = primary ? '#DBEAFE' : C.sub;
  let s = `<rect x="${x}" y="${y}" width="${width}" height="${h}" rx="8" fill="${fill}" stroke="${stroke}"/>`;
  s += T(x + width / 2, y + h / 2 + 6, label, { size: 16, weight: 600, fill: tc, anchor: 'middle' });
  return { svg: s, w: width, h };
}
function codeBlock(x, y, w, lines, { lh = 24, pad = 14, fs = 14.5 } = {}) {
  const h = pad * 2 + lines.length * lh;
  let s = `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="8" fill="${C.codebg}" stroke="${C.codeline}"/>`;
  lines.forEach((ln, i) => {
    const rowY = y + pad + lh * i;
    if (ln.t === 'add') s += `<rect x="${x + 2}" y="${rowY}" width="${w - 4}" height="${lh}" fill="${C.greenbg}"/>`;
    if (ln.t === 'del') s += `<rect x="${x + 2}" y="${rowY}" width="${w - 4}" height="${lh}" fill="${C.redbg}"/>`;
    const col = ln.t === 'add' ? C.green2 : ln.t === 'del' ? C.red : C.sub;
    s += T(x + 14, rowY + lh * 0.72, ln.x, { size: fs, mono: true, fill: col });
  });
  return { svg: s, h };
}
function pill(x, y, label, { bg = C.pill, fg = C.pillink } = {}) {
  const w = label.length * 7.5 + 22;
  return { svg: `<rect x="${x}" y="${y}" width="${w}" height="24" rx="12" fill="${bg}" stroke="${C.greenline}"/>` + T(x + w / 2, y + 16, label, { size: 12.5, weight: 600, fill: fg, anchor: 'middle' }), w };
}
function render(name, w, h, inner) {
  const svg = wrap(w, h, inner);
  fs.writeFileSync(`${OUT}/${name}.svg`, svg);
  return sharp(Buffer.from(svg)).flatten({ background: C.bg }).png({ compressionLevel: 9 })
    .toFile(`${OUT}/${name}.png`).then(() => console.log('  ', name + '.png'));
}
function wrapText(str, max) {
  const words = str.split(' '); const lines = []; let cur = '';
  words.forEach(w => { if ((cur + ' ' + w).trim().length > max) { lines.push(cur.trim()); cur = w; } else cur += ' ' + w; });
  if (cur.trim()) lines.push(cur.trim());
  return lines;
}

// ---------- Screenshot 1: HERO ----------
function ss1() {
  let s = page(1280, 800);
  s += icon(70, 56, 46) + T(132, 78, 'pr-feedback -> md', { size: 19, weight: 700, mono: true, fill: C.ink }) + T(132, 100, 'Azure DevOps & GitHub PR review feedback, exported for AI', { size: 14, fill: C.sub });
  s += T(70, 240, 'Twenty review comments?', { size: 56, weight: 800, fill: C.ink });
  s += T(70, 308, 'One click. One file. Done.', { size: 56, weight: 800, fill: C.green2 });
  s += T(70, 364, 'Every comment, code highlight, suggestion & reply — exported to Markdown', { size: 23, fill: C.sub });
  s += T(70, 396, 'with built-in AI agent instructions. Paste into Copilot, Cursor or Claude.', { size: 23, fill: C.sub });

  const by = 470;
  s += card(70, by, 360, 250, 16);
  s += winbar(70, by, 360, 'Azure DevOps · GitHub · PR ' + D.prNum);
  s += T(94, by + 76, 'Your PR header', { size: 13, weight: 600, fill: C.faint });
  s += exportButton(94, by + 92, { highlight: true }).svg;
  s += T(94, by + 178, 'One button. No copy-paste,', { size: 15, fill: C.sub });
  s += T(94, by + 202, 'no missed comments.', { size: 15, fill: C.sub });

  s += arrow(472, by + 92, 88, 64, C.green);
  s += T(516, by + 190, 'one click', { size: 13, mono: true, fill: C.faint, anchor: 'middle' });

  const dx = 600, dw = 610;
  s += card(dx, by, dw, 250, 16);
  s += winbar(dx, by, dw, D.md + ' — copied to clipboard');
  s += T(dx + 24, by + 76, '**Instructions for the AI coding agent**', { size: 13, mono: true, weight: 700, fill: C.cyan });
  s += T(dx + 24, by + 98, '1. Deep-analyze first…  2. Implement carefully…', { size: 12, mono: true, fill: C.faint });
  s += T(dx + 24, by + 130, `## ${D.file1} — lines 5-6 · Active`, { size: 13.5, mono: true, weight: 700, fill: C.green2 });
  s += codeBlock(dx + 24, by + 144, dw - 48, [
    { t: 'del', x: `- 5      "${D.mailOld}"` },
    { t: 'add', x: `+ 6      "${D.mailNew}"` }
  ], { lh: 22, fs: 13 }).svg;
  s += T(dx + 24, by + 222, D.rev1, { size: 13.5, weight: 700, fill: C.ink }) + T(dx + 130, by + 222, '2026-05-12', { size: 12, fill: C.faint });
  s += T(dx + 24, by + 242, 'Point these alerts at the on-call list.', { size: 13.5, fill: C.sub });
  return render('screenshot-1-hero', 1280, 800, s);
}

// ---------- Screenshot 2: the button + dropdown ----------
function ss2() {
  let s = page(1280, 800);
  s += T(80, 96, 'One button, right in your pull request header', { size: 40, weight: 800, fill: C.ink });
  s += T(80, 140, 'On Azure DevOps and GitHub. Choose unresolved only — or everything, incl. resolved.', { size: 20, fill: C.sub });

  const hx = 80, hy = 180, hw = 1120, hh = 380;
  s += card(hx, hy, hw, hh, 16);
  s += winbar(hx, hy, hw, 'dev.azure.com · pull request !' + D.prNum);
  s += T(hx + 32, hy + 88, D.prTitle, { size: 22, weight: 700, fill: C.ink });
  const active = pill(hx + 32, hy + 104, 'Active'); s += active.svg;
  s += T(hx + 32 + active.w + 12, hy + 121, `!${D.prNum}  ·  ${D.author}  →  ${D.into}`, { size: 14, fill: C.sub });

  // buttons row (right → left)
  const rowY = hy + 62;
  let rcur = hx + hw - 32;
  const setac = boltBtn(rcur - 190, rowY, 'Set auto-complete', { primary: true, w: 190 }); s += setac.svg; rcur -= (190 + 12);
  const appr = boltBtn(rcur - 120, rowY, 'Approve', { w: 120 }); s += appr.svg; rcur -= (120 + 12);
  const ebx = rcur - EBW; const eb = exportButton(ebx, rowY, { highlight: true }); rcur -= (EBW + 12);

  // tabs
  s += `<line x1="${hx + 32}" y1="${hy + 158}" x2="${hx + hw - 32}" y2="${hy + 158}" stroke="${C.line}"/>`;
  ['Overview', 'Files', 'Updates', 'Commits'].forEach((t, i) => {
    const tx = hx + 32 + i * 96; const on = t === 'Files';
    s += T(tx, hy + 148, t, { size: 15, weight: on ? 700 : 500, fill: on ? C.green2 : C.faint });
    if (on) s += `<rect x="${tx - 2}" y="${hy + 156}" width="46" height="3" rx="1.5" fill="${C.green}"/>`;
  });

  // diff snippet (drawn before the floating menu)
  s += T(hx + 32, hy + 198, D.file1, { size: 14, weight: 700, mono: true, fill: C.cyan });
  const p2 = pill(hx + 32 + 180, hy + 183, '-1 +1', { bg: C.card2, fg: C.sub }); s += p2.svg;
  s += codeBlock(hx + 32, hy + 210, hw - 64, [
    { t: 'plain', x: '  5          "on_failure": [' },
    { t: 'del', x: '- 6              "' + D.mailOld + '"' },
    { t: 'add', x: '+ 6              "' + D.mailNew + '"' }
  ], { lh: 22, fs: 13.5 }).svg;

  // helper strip
  s += T(hx + 32, hy + hh - 52, 'Copies to your clipboard AND downloads a .md file.', { size: 16, weight: 700, fill: C.ink });
  s += T(hx + 32, hy + hh - 28, 'Opens every collapsed file & thread for you — no comment is missed.', { size: 14, fill: C.sub });

  // GitHub PR header variant (below the Azure DevOps one)
  const gx = hx, gy = hy + hh + 24, gw = hw, gh = 800 - (hy + hh + 24) - 24;
  s += card(gx, gy, gw, gh, 16);
  s += winbar(gx, gy, gw, 'github.com · pull request #' + D.prNum);
  const grow = gy + 52;
  const code = `<rect x="${gx + gw - 32 - 96}" y="${grow}" width="96" height="42" rx="8" fill="#1F883D" stroke="#2EA043"/>` +
    T(gx + gw - 32 - 48, grow + 27, 'Code', { size: 16, weight: 700, fill: '#FFFFFF', anchor: 'middle' });
  s += code;
  s += exportButton(gx + gw - 32 - 96 - 12 - EBW, grow, { highlight: true }).svg;
  s += T(gx + 32, gy + 82, D.prTitle, { size: 21, weight: 700, fill: C.ink }) +
    T(gx + 32 + D.prTitle.length * 9.4 + 8, gy + 82, '#' + D.prNum, { size: 21, fill: C.faint });
  const open = pill(gx + 32, gy + 96, 'Open'); s += open.svg;
  s += T(gx + 32 + open.w + 12, gy + 113, `${D.author} wants to merge into ${D.into}`, { size: 14, fill: C.sub });
  s += `<line x1="${gx + 32}" y1="${gy + gh - 14}" x2="${gx + gw - 32}" y2="${gy + gh - 14}" stroke="${C.line}"/>`;
  let gtx = gx + 32;
  ['Conversation', 'Commits', 'Checks', 'Files changed'].forEach(t => {
    const on = t === 'Conversation';
    s += T(gtx, gy + gh - 22, t, { size: 15, weight: on ? 700 : 500, fill: on ? C.green2 : C.faint });
    if (on) s += `<rect x="${gtx - 2}" y="${gy + gh - 16}" width="${t.length * 8.6}" height="3" rx="1.5" fill="${C.green}"/>`;
    gtx += t.length * 8.6 + 34;
  });

  // export button + dropdown (drawn LAST, on top)
  s += eb.svg;
  const menuX = ebx, menuY = rowY + EBH + 14, mw = 360, mh = 128;
  s += card(menuX, menuY, mw, mh, 12);
  s += T(menuX + 20, menuY + 34, 'Export unresolved only', { size: 16, weight: 600, fill: C.ink });
  s += T(menuX + 20, menuY + 55, 'Active / Pending threads', { size: 12.5, fill: C.faint });
  s += `<line x1="${menuX + 12}" y1="${menuY + 66}" x2="${menuX + mw - 12}" y2="${menuY + 66}" stroke="${C.line}"/>`;
  s += `<rect x="${menuX + 4}" y="${menuY + 70}" width="${mw - 8}" height="54" rx="8" fill="${C.pill}" stroke="${C.greenline}"/>`;
  s += T(menuX + 20, menuY + 96, 'Export all feedback', { size: 16, weight: 700, fill: C.green2 });
  s += T(menuX + 20, menuY + 116, "Incl. Resolved, Closed, Fixed, Won't Fix", { size: 12.5, fill: C.sub });
  return render('screenshot-2-button', 1280, 800, s);
}

// ---------- Screenshot 3: the markdown you get ----------
function ss3() {
  let s = page(1280, 800);
  s += T(80, 96, 'Agent-ready Markdown — instructions included', { size: 40, weight: 800, fill: C.ink });
  s += T(80, 140, 'Every export starts with instructions for your AI agent, then file path, line range, diff, suggestions & replies.', { size: 20, fill: C.sub });

  const x = 80, y = 190, w = 1120, h = 520;
  s += card(x, y, w, h, 16);
  s += winbar(x, y, w, D.md);
  let cy = y + 82;
  s += T(x + 32, cy, `# PR Feedback (PR !${D.prNum}) — 3 threads (all statuses)`, { size: 17, weight: 700, mono: true, fill: C.ink }); cy += 36;
  s += T(x + 32, cy, '**Instructions for the AI coding agent**', { size: 14, mono: true, weight: 700, fill: C.cyan }); cy += 24;
  s += T(x + 32, cy, '1. Deep-analyze first.  2. Act on Active threads only — resolved ones are reference.', { size: 13, mono: true, fill: C.sub }); cy += 20;
  s += T(x + 32, cy, '3. Implement carefully.  4. Change only what makes sense.  5. One-line reply per comment.', { size: 13, mono: true, fill: C.sub }); cy += 34;
  s += T(x + 32, cy, `## ${D.file1} — lines 5-6  ·  Active`, { size: 15, mono: true, weight: 700, fill: C.green2 }); cy += 28;
  s += T(x + 32, cy, 'Highlighted code', { size: 14, weight: 700, fill: C.sub }); cy += 12;
  const cb = codeBlock(x + 32, cy, w - 64, [
    { t: 'plain', x: '  5      "on_failure": [' },
    { t: 'del', x: `- 6          "${D.mailOld}"` },
    { t: 'add', x: `+ 6          "${D.mailNew}"` },
    { t: 'plain', x: '  7      ],' }
  ]); s += cb.svg; cy += cb.h + 30;
  s += `<rect x="${x + 32}" y="${cy - 18}" width="4" height="72" rx="2" fill="${C.line2}"/>`;
  s += T(x + 48, cy, D.rev1, { size: 15, weight: 700, fill: C.ink }) + T(x + 160, cy, '2026-05-12T00:57Z', { size: 12.5, fill: C.faint }); cy += 24;
  s += T(x + 48, cy, 'Please point these alerts at the on-call distribution list.', { size: 15, fill: C.sub }); cy += 34;
  s += replyArrow(x + 40, cy - 12, 16, C.faint);
  s += T(x + 68, cy, `Reply — ${D.rev2}`, { size: 15, weight: 700, fill: C.ink }) + T(x + 290, cy, '2026-05-12T07:24Z', { size: 12.5, fill: C.faint }); cy += 24;
  s += T(x + 68, cy, 'Good catch — updated in the latest push.', { size: 15, fill: C.sub });
  return render('screenshot-3-markdown', 1280, 800, s);
}

// ---------- Screenshot 4: hand it to your AI agent ----------
function ss4() {
  let s = page(1280, 800);
  s += T(80, 96, 'Paste it. The review implements itself.', { size: 40, weight: 800, fill: C.ink });
  s += T(80, 140, 'The built-in instructions make your agent analyze, apply what makes sense, and draft replies to reviewers.', { size: 20, fill: C.sub });

  const lx = 80, ly = 210, lw = 470, lh = 470;
  s += card(lx, ly, lw, lh, 16);
  s += winbar(lx, ly, lw, D.md);
  const mdLines = [
    '**Instructions for the agent**',
    '1. Deep-analyze first…',
    '2. Implement carefully…', '',
    `## ${D.file1} — lines 5-6`, `- "${D.mailOld}"`, `+ "${D.mailNew}"`,
    `${D.rev1}:`, 'Point alerts at on-call list.', '',
    `## ${D.file2} — line 88`, `${D.rev2}:`, 'Rename run_ts -> run_start_ts.'
  ];
  mdLines.forEach((l, i) => {
    const col = l.startsWith('+') ? C.green2 : l.startsWith('-') ? C.red : l.startsWith('##') ? C.green2 : l.startsWith('**') ? C.cyan : l.endsWith(':') ? C.ink : C.sub;
    s += T(lx + 24, ly + 74 + i * 27, l, { size: 13.5, mono: true, fill: col, weight: (l.startsWith('##') || l.startsWith('**')) ? 700 : 400 });
  });

  s += arrow(590, ly + 200, 80, 60, C.green);

  const rx = 710, ry = 210, rw = 490, rh = 470;
  s += card(rx, ry, rw, rh, 16);
  s += winbar(rx, ry, rw, 'ai coding agent');
  s += T(rx + 24, ry + 74, 'Applying 8 review comments from the PR…', { size: 14.5, weight: 600, fill: C.ink });
  const tasks = [
    'Analyzed all threads before editing',
    'Updated failure-alert recipients',
    'Renamed run_ts -> run_start_ts',
    'Applied suggested config change',
    'Skipped 1 suggestion — reason given',
    'Drafted a one-line reply per comment'
  ];
  tasks.forEach((t, i) => {
    const ty = ry + 104 + i * 46;
    s += check(rx + 24, ty, 22, C.green);
    s += T(rx + 58, ty + 17, t, { size: 14.5, fill: C.ink });
  });
  s += `<rect x="${rx + 24}" y="${ry + rh - 62}" width="${rw - 48}" height="38" rx="8" fill="${C.pill}" stroke="${C.greenline}"/>`;
  s += T(rx + rw / 2, ry + rh - 38, 'All comments addressed — ready to push', { size: 13.5, weight: 600, fill: C.green2, anchor: 'middle' });
  return render('screenshot-4-ai', 1280, 800, s);
}

// ---------- Screenshot 5: how it works + features ----------
function ss5() {
  let s = page(1280, 800);
  s += T(80, 96, 'Three steps. Zero setup.', { size: 40, weight: 800, fill: C.ink });
  s += T(80, 140, 'No account, no API key, no config — and no data ever leaves your browser.', { size: 20, fill: C.sub });
  const steps = [
    ['01', 'Open your pull request', 'Azure DevOps or GitHub, any tab with reviews — every comment is found.'],
    ['02', 'Click Export feedback', 'Pick unresolved only, or all threads incl. resolved.'],
    ['03', 'Paste into your AI agent', 'Instructions are built in — paste as-is, no prompt to write.']
  ];
  steps.forEach((st, i) => {
    const x = 80 + i * 375, y = 190, w = 345, h = 220;
    s += card(x, y, w, h, 16);
    s += T(x + 28, y + 52, '$ step/' + st[0], { size: 15, weight: 700, mono: true, fill: C.green2 });
    s += T(x + 28, y + 96, st[1], { size: 21, weight: 700, fill: C.ink });
    wrapText(st[2], 30).forEach((ln, j) => { s += T(x + 28, y + 130 + j * 26, ln, { size: 15, fill: C.sub }); });
  });
  const fy = 460, fx = 80, fw = 1120, fh = 250;
  s += card(fx, fy, fw, fh, 16);
  s += T(fx + 32, fy + 46, "What's inside every export", { size: 20, weight: 700, fill: C.ink });
  const feats = [
    'Built-in AI agent instructions', 'File path + line number & range',
    'Highlighted diff (+/-)', 'Code suggestions',
    'Every comment & reply, with author', 'PR-level (general) comments',
    'Azure DevOps, GitHub & GHE Cloud', 'Clipboard + .md download'
  ];
  feats.forEach((f, i) => {
    const col = i % 2, row = Math.floor(i / 2);
    const x = fx + 40 + col * 560, y = fy + 92 + row * 38;
    s += check(x, y - 16, 20, C.green);
    s += T(x + 32, y, f, { size: 16, fill: C.ink });
  });
  return render('screenshot-5-how', 1280, 800, s);
}

// ---------- Screenshot 6: full multi-thread export ----------
function docThread(x, y, w, t) {
  let s = '', cy = y;
  s += T(x, cy, `## ${t.file} — ${t.loc}  ·  ${t.status}`, { size: 12.5, mono: true, weight: 700, fill: t.status === 'Resolved' ? C.faint : C.green2 }); cy += 20;
  if (t.highlight) {
    s += T(x, cy, 'Highlighted code', { size: 10.5, weight: 700, fill: C.sub }); cy += 8;
    const cb = codeBlock(x, cy, w, t.highlight, { lh: 17, pad: 8, fs: 10.8 }); s += cb.svg; cy += cb.h + 12;
  }
  if (t.suggestion) {
    s += T(x, cy, 'Suggested change', { size: 10.5, weight: 700, fill: C.sub }); cy += 8;
    const cb = codeBlock(x, cy, w, t.suggestion, { lh: 17, pad: 8, fs: 10.8 }); s += cb.svg; cy += cb.h + 12;
  }
  s += T(x, cy, t.author, { size: 12, weight: 700, fill: C.ink }); cy += 16;
  wrapText(t.comment, Math.floor(w / 6.4)).forEach(ln => { s += T(x, cy, ln, { size: 12, fill: C.sub }); cy += 15; });
  if (t.reply) {
    cy += 3; s += replyArrow(x, cy - 9, 12, C.faint);
    s += T(x + 20, cy, 'Reply — ' + t.reply.author, { size: 12, weight: 700, fill: C.ink }); cy += 16;
    wrapText(t.reply.text, Math.floor((w - 20) / 6.4)).forEach(ln => { s += T(x + 20, cy, ln, { size: 12, fill: C.sub }); cy += 15; });
  }
  return { svg: s, h: cy - y };
}
function ss6() {
  let s = page(1280, 800);
  s += T(80, 96, 'Every thread — in one Markdown file', { size: 40, weight: 800, fill: C.ink });
  s += T(80, 140, 'Multiple files, multiple code highlights and suggestions, every comment and reply — one export.', { size: 20, fill: C.sub });

  const cx = 64, cy0 = 172, cw = 1152, ch = 596;
  s += card(cx, cy0, cw, ch, 16);
  s += winbar(cx, cy0, cw, D.md + ' · 6 threads');
  s += T(cx + 32, cy0 + 76, '# PR Feedback (PR !' + D.prNum + ') — 6 threads (all statuses)', { size: 16, weight: 700, mono: true, fill: C.ink });
  s += T(cx + 32, cy0 + 100, '**Instructions for the AI coding agent** — deep-analyze, implement carefully, reply per comment…', { size: 12, mono: true, fill: C.faint });
  s += `<line x1="${cx + 32}" y1="${cy0 + 114}" x2="${cx + cw - 32}" y2="${cy0 + 114}" stroke="${C.line}"/>`;

  const colW = 524, col1 = cx + 32, col2 = cx + 32 + colW + 40, top = cy0 + 140;
  const left = [
    {
      file: D.file1, loc: 'lines 5-6', status: 'Active',
      highlight: [{ t: 'plain', x: '  5   "on_failure": [' }, { t: 'del', x: '- 6       "' + D.mailOld + '"' }, { t: 'add', x: '+ 6       "' + D.mailNew + '"' }],
      suggestion: [{ t: 'del', x: '- 6   "' + D.mailOld + '"' }, { t: 'add', x: '+ 6   "' + D.mailNew + '"' }],
      author: D.rev1, comment: 'Point these alerts at the on-call distribution list.',
      reply: { author: D.rev2, text: 'Good catch — updated in the latest push.' }
    },
    {
      file: D.file2, loc: 'line 142', status: 'Resolved',
      suggestion: [{ t: 'del', x: '- if retries > 3:' }, { t: 'add', x: '+ if retries >= MAX_RETRIES:' }],
      author: D.rev2, comment: 'Extract the magic number into a named constant.'
    }
  ];
  const right = [
    {
      file: D.file2, loc: 'lines 88-90', status: 'Active',
      highlight: [{ t: 'add', x: '+ 88  start = run_ts.replace(minute=0)' }, { t: 'add', x: '+ 89  end = start + timedelta(hours=6)' }, { t: 'plain', x: '  90  return start, end' }],
      author: D.rev1, comment: 'Rename run_ts -> run_start_ts for clarity.'
    },
    {
      file: '/src/query.sql', loc: 'lines 12-18', status: 'Active',
      highlight: [{ t: 'plain', x: '  12  SELECT id, status, count(*)' }, { t: 'del', x: '- 13  FROM runs WHERE status = "fail"' }, { t: 'add', x: '+ 13  FROM runs WHERE status IN (...)' }, { t: 'plain', x: '  14  GROUP BY id, status' }],
      suggestion: [{ t: 'del', x: '- HAVING count(*) > 0' }, { t: 'add', x: '+ HAVING count(*) >= 1' }],
      author: D.rev2, comment: 'Use the step column instead of recomputing this.'
    }
  ];
  let yy = top;
  left.forEach(t => { const b = docThread(col1, yy, colW, t); s += b.svg; yy += b.h + 22; });
  yy = top;
  right.forEach(t => { const b = docThread(col2, yy, colW, t); s += b.svg; yy += b.h + 22; });

  // fade + "more" hint at the bottom
  s += `<defs><linearGradient id="fade" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${C.card}" stop-opacity="0"/><stop offset="1" stop-color="${C.card}" stop-opacity="1"/></linearGradient></defs>`;
  s += `<rect x="${cx + 1}" y="${cy0 + ch - 70}" width="${cw - 2}" height="52" fill="url(#fade)"/>`;
  s += T(cx + cw / 2, cy0 + ch - 22, '…and 2 more threads', { size: 13, weight: 600, fill: C.faint, anchor: 'middle' });
  return render('screenshot-6-full-export', 1280, 800, s);
}

// ---------- Small promo tile 440x280 ----------
function tile() {
  let s = page(440, 280);
  s += icon(28, 30, 72);
  s += T(116, 62, 'PR Feedback', { size: 30, weight: 800, fill: C.ink });
  s += T(116, 92, 'to Markdown', { size: 30, weight: 800, fill: C.green2 });
  s += `<line x1="30" y1="150" x2="410" y2="150" stroke="${C.line2}"/>`;
  s += T(30, 190, 'Export Azure DevOps & GitHub', { size: 18, fill: C.sub });
  s += T(30, 216, 'PR feedback for your AI agent —', { size: 18, fill: C.sub });
  s += T(30, 242, 'in one click.', { size: 18, weight: 700, fill: C.ink });
  return render('promo-small-440x280', 440, 280, s);
}

// ---------- Marquee 1400x560 ----------
function marquee() {
  let s = page(1400, 560);
  s += icon(80, 66, 64);
  s += T(162, 94, 'pr-feedback -> md', { size: 28, weight: 800, mono: true, fill: C.ink });
  s += T(162, 124, 'Azure DevOps & GitHub PR review feedback, exported for AI', { size: 18, fill: C.sub });
  s += T(80, 240, 'Ship the review,', { size: 48, weight: 800, fill: C.ink });
  s += T(80, 298, 'not the copy-paste.', { size: 48, weight: 800, fill: C.green2 });
  const bullets = ['Every comment, diff, suggestion & reply', 'Built-in AI agent instructions', 'Azure DevOps · GitHub · GitHub Enterprise', 'No API key · nothing leaves your browser'];
  bullets.forEach((b, i) => { const y = 366 + i * 40; s += check(80, y - 16, 22, C.green); s += T(116, y, b, { size: 19, fill: C.sub }); });

  const dx = 830, dy = 100, dw = 490, dh = 370;
  s += card(dx, dy, dw, dh, 16);
  s += winbar(dx, dy, dw, D.md + ' — copied to clipboard');
  s += T(dx + 24, dy + 76, '**Instructions for the AI coding agent**', { size: 13, mono: true, weight: 700, fill: C.cyan });
  s += T(dx + 24, dy + 98, '1. Deep-analyze…  2. Implement carefully…', { size: 12, mono: true, fill: C.faint });
  s += T(dx + 24, dy + 132, `## ${D.file1} — lines 5-6 · Active`, { size: 14, mono: true, weight: 700, fill: C.green2 });
  const cb = codeBlock(dx + 24, dy + 146, dw - 48, [
    { t: 'del', x: `- "${D.mailOld}"` },
    { t: 'add', x: `+ "${D.mailNew}"` }
  ], { lh: 24, fs: 13.5 }); s += cb.svg;
  let yy = dy + 146 + cb.h + 34;
  s += T(dx + 24, yy, D.rev1, { size: 14, weight: 700, fill: C.ink }); yy += 24;
  s += T(dx + 24, yy, 'Point alerts at the on-call list.', { size: 14, fill: C.sub }); yy += 34;
  s += replyArrow(dx + 22, yy - 12, 15, C.faint);
  s += T(dx + 48, yy, `Reply — ${D.rev2}`, { size: 14, weight: 700, fill: C.ink }); yy += 24;
  s += T(dx + 48, yy, 'Good catch — updated.', { size: 14, fill: C.sub });
  return render('promo-marquee-1400x560', 1400, 560, s);
}

(async () => {
  console.log('Rendering store assets to', OUT);
  await ss1(); await ss2(); await ss3(); await ss4(); await ss5(); await ss6();
  await tile(); await marquee();
  console.log('done');
})();
