// Regenerate all Chrome Web Store assets (screenshots + promo tiles).
//   cd store-assets && npm install && npm run build
// Outputs PNG (+ SVG source) next to this file. Edit the DUMMY `D` data or
// the C palette to taste. Pure SVG -> PNG via sharp; no browser needed.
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
  blue1: '#3a9bef', blue2: '#0a63c9', deep: '#06336f',
  ink: '#16212e', sub: '#5c6b7a', faint: '#8a99a8',
  page: '#eef2f8', card: '#ffffff', line: '#dbe3ee',
  codebg: '#f6f8fa', codeline: '#e3e9f0',
  green: '#1a7f37', greenbg: '#e6ffec', red: '#cf222e', redbg: '#ffe9e7',
  pill: '#e7f0ff', pillink: '#0a63c9'
};
const SANS = 'Helvetica, Arial, sans-serif';
const MONO = 'Menlo, Monaco, Courier New, monospace';
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

function defs() {
  return `<defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${C.blue1}"/><stop offset="1" stop-color="${C.deep}"/></linearGradient>
    <linearGradient id="ig" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${C.blue1}"/><stop offset="1" stop-color="${C.blue2}"/></linearGradient>
  </defs>`;
}
function wrap(w, h, inner) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" font-family="${SANS}">${defs()}${inner}</svg>`;
}
function T(x, y, str, o = {}) {
  const { size = 20, weight = 400, fill = C.ink, mono = false, anchor = 'start', ls = 0, op = 1 } = o;
  return `<text x="${x}" y="${y}" font-family="${mono ? MONO : SANS}" font-size="${size}" font-weight="${weight}" fill="${fill}" text-anchor="${anchor}"${ls ? ` letter-spacing="${ls}"` : ''}${op !== 1 ? ` opacity="${op}"` : ''}>${esc(str)}</text>`;
}
function card(x, y, w, h, r = 16, fill = C.card, shadow = true) {
  let s = '';
  if (shadow) s += `<rect x="${x + 2}" y="${y + 8}" width="${w}" height="${h}" rx="${r}" fill="#06336f" opacity="0.13"/>`;
  s += `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${fill}" stroke="${C.line}" stroke-width="1"/>`;
  return s;
}
function icon(x, y, size) {
  const s = size / 128;
  return `<g transform="translate(${x},${y}) scale(${s})">
    <rect x="2" y="2" width="124" height="124" rx="28" fill="url(#ig)"/>
    <path d="M30 26 H98 a12 12 0 0 1 12 12 V78 a12 12 0 0 1 -12 12 H62 L42 108 V90 H30 a12 12 0 0 1 -12 -12 V38 a12 12 0 0 1 12 -12 Z" fill="#ffffff"/>
    <g fill="${C.blue2}"><rect x="58" y="38" width="12" height="24" rx="3"/><path d="M45 56 L64 78 L83 56 Z"/></g>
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
    <path d="M${x + r * 0.5} ${y + r} L${x + r * 0.85} ${y + r * 1.35} L${x + r * 1.5} ${y + r * 0.62}" fill="none" stroke="#fff" stroke-width="${s * 0.13}" stroke-linecap="round" stroke-linejoin="round"/>`;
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
  const stroke = highlight ? C.blue2 : '#c7d0db';
  let s = `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="7" fill="#ffffff" stroke="${stroke}" stroke-width="${highlight ? 2 : 1}"/>`;
  s += downloadGlyph(x + 15, y + h / 2 - 9, 18, C.blue2);
  s += T(x + 42, y + h / 2 + 6, 'Export feedback', { size: 15, weight: 600, fill: C.ink });
  s += `<line x1="${x + w - 38}" y1="${y + 9}" x2="${x + w - 38}" y2="${y + h - 9}" stroke="#c7d0db"/>`;
  s += chevron(x + w - 27, y + h / 2 - 3, 12, C.ink);
  return { svg: s, w, h };
}
function boltBtn(x, y, label, { primary = false, w = null } = {}) {
  const width = w || (label.length * 9 + 44);
  const h = 42;
  const fill = primary ? C.blue2 : '#ffffff';
  const stroke = primary ? C.blue2 : '#c7d0db';
  const tc = primary ? '#ffffff' : C.ink;
  let s = `<rect x="${x}" y="${y}" width="${width}" height="${h}" rx="7" fill="${fill}" stroke="${stroke}"/>`;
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
    const col = ln.t === 'add' ? C.green : ln.t === 'del' ? C.red : C.ink;
    s += T(x + 14, rowY + lh * 0.72, ln.x, { size: fs, mono: true, fill: col });
  });
  return { svg: s, h };
}
function pill(x, y, label, { bg = C.pill, fg = C.pillink } = {}) {
  const w = label.length * 7.5 + 22;
  return { svg: `<rect x="${x}" y="${y}" width="${w}" height="24" rx="12" fill="${bg}"/>` + T(x + w / 2, y + 16, label, { size: 12.5, weight: 600, fill: fg, anchor: 'middle' }), w };
}
function render(name, w, h, inner) {
  const svg = wrap(w, h, inner);
  fs.writeFileSync(`${OUT}/${name}.svg`, svg);
  return sharp(Buffer.from(svg)).flatten({ background: '#ffffff' }).png({ compressionLevel: 9 })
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
  let s = `<rect width="1280" height="800" fill="url(#bg)"/>`;
  s += `<circle cx="1120" cy="120" r="240" fill="#ffffff" opacity="0.05"/><circle cx="180" cy="720" r="200" fill="#ffffff" opacity="0.05"/>`;
  s += icon(70, 60, 46) + T(134, 82, 'Azure DevOps PR Feedback', { size: 19, weight: 700, fill: '#fff' }) + T(134, 104, 'Export to Markdown for AI', { size: 14, fill: '#cfe1fb' });
  s += T(70, 250, 'Turn PR review feedback', { size: 58, weight: 800, fill: '#ffffff' });
  s += T(70, 318, 'into AI-ready Markdown.', { size: 58, weight: 800, fill: '#ffffff' });
  s += T(70, 372, 'Every comment, code highlight, suggestion & reply —', { size: 24, fill: '#dcebfe' });
  s += T(70, 406, 'exported in one click, ready to paste into your AI agent.', { size: 24, fill: '#dcebfe' });

  const by = 476;
  s += card(70, by, 360, 236, 16, '#ffffff');
  s += T(94, by + 40, 'Your PR header', { size: 14, weight: 600, fill: C.faint });
  s += exportButton(94, by + 60, { highlight: true }).svg;
  s += T(94, by + 156, 'One button. No copy-paste,', { size: 15, fill: C.sub });
  s += T(94, by + 180, 'no missed comments.', { size: 15, fill: C.sub });

  s += arrow(470, by + 86, 90, 64, '#ffffff');

  const dx = 600, dw = 610;
  s += card(dx, by, dw, 236, 16, '#ffffff');
  s += T(dx + 24, by + 40, D.md, { size: 15, weight: 700, mono: true, fill: C.blue2 });
  s += `<line x1="${dx}" y1="${by + 54}" x2="${dx + dw}" y2="${by + 54}" stroke="${C.line}"/>`;
  s += T(dx + 24, by + 86, `## ${D.file1} — lines 5-6`, { size: 13.5, mono: true, weight: 700, fill: C.ink });
  s += codeBlock(dx + 24, by + 100, dw - 48, [
    { t: 'del', x: `- 5      "${D.mailOld}"` },
    { t: 'add', x: `+ 6      "${D.mailNew}"` }
  ], { lh: 22, fs: 13 }).svg;
  s += T(dx + 24, by + 204, D.rev1, { size: 13.5, weight: 700, fill: C.ink }) + T(dx + 130, by + 204, '2026-05-12', { size: 12, fill: C.faint });
  s += T(dx + 24, by + 226, 'Point these alerts at the on-call list.', { size: 13.5, fill: C.sub });
  return render('screenshot-1-hero', 1280, 800, s);
}

// ---------- Screenshot 2: the button + dropdown ----------
function ss2() {
  let s = `<rect width="1280" height="800" fill="${C.page}"/>`;
  s += T(80, 96, 'One button in your pull request header', { size: 40, weight: 800, fill: C.ink });
  s += T(80, 140, 'Active on the Files view. Choose unresolved only — or everything, including resolved threads.', { size: 20, fill: C.sub });

  const hx = 80, hy = 200, hw = 1120, hh = 360;
  s += card(hx, hy, hw, hh, 16, '#ffffff');
  s += T(hx + 32, hy + 56, `${D.prNum ? '' : ''}${D.prTitle}`, { size: 22, weight: 700, fill: C.ink });
  const active = pill(hx + 32, hy + 74, 'Active'); s += active.svg;
  s += T(hx + 32 + active.w + 12, hy + 91, `!${D.prNum}  ·  ${D.author}  →  ${D.into}`, { size: 14, fill: C.sub });

  // buttons row (right → left)
  const rowY = hy + 34;
  let rcur = hx + hw - 32;
  const setac = boltBtn(rcur - 190, rowY, 'Set auto-complete', { primary: true, w: 190 }); s += setac.svg; rcur -= (190 + 12);
  const appr = boltBtn(rcur - 120, rowY, 'Approve', { w: 120 }); s += appr.svg; rcur -= (120 + 12);
  const ebx = rcur - EBW; const eb = exportButton(ebx, rowY, { highlight: true }); rcur -= (EBW + 12);

  // tabs
  s += `<line x1="${hx + 32}" y1="${hy + 128}" x2="${hx + hw - 32}" y2="${hy + 128}" stroke="${C.line}"/>`;
  ['Overview', 'Files', 'Updates', 'Commits'].forEach((t, i) => {
    const tx = hx + 32 + i * 96; const on = t === 'Files';
    s += T(tx, hy + 118, t, { size: 15, weight: on ? 700 : 500, fill: on ? C.blue2 : C.sub });
    if (on) s += `<rect x="${tx - 2}" y="${hy + 126}" width="46" height="3" rx="1.5" fill="${C.blue2}"/>`;
  });

  // diff snippet (drawn before the floating menu)
  s += T(hx + 32, hy + 168, D.file1, { size: 14, weight: 700, mono: true, fill: C.ink });
  const p2 = pill(hx + 32 + 180, hy + 153, '-1 +1', { bg: '#eef2f8', fg: C.sub }); s += p2.svg;
  s += codeBlock(hx + 32, hy + 180, hw - 64, [
    { t: 'plain', x: '  5          "on_failure": [' },
    { t: 'del', x: '- 6              "' + D.mailOld + '"' },
    { t: 'add', x: '+ 6              "' + D.mailNew + '"' }
  ], { lh: 22, fs: 13.5 }).svg;

  // helper strip
  s += T(hx + 32, hy + hh - 52, 'Copies to your clipboard AND downloads a .md file.', { size: 16, weight: 700, fill: C.ink });
  s += T(hx + 32, hy + hh - 28, 'Automatically expands collapsed & resolved threads before exporting.', { size: 14, fill: C.sub });

  // export button + dashed ring + dropdown (drawn LAST, on top)
  s += eb.svg;
  s += `<rect x="${ebx - 6}" y="${rowY - 6}" width="${EBW + 12}" height="${EBH + 12}" rx="11" fill="none" stroke="${C.blue2}" stroke-width="2.5" stroke-dasharray="6 5"/>`;
  const menuX = ebx, menuY = rowY + EBH + 12, mw = 360, mh = 128;
  s += card(menuX, menuY, mw, mh, 12, '#ffffff');
  s += T(menuX + 20, menuY + 34, 'Export unresolved only', { size: 16, weight: 600, fill: C.ink });
  s += T(menuX + 20, menuY + 55, 'Active / Pending threads', { size: 12.5, fill: C.faint });
  s += `<line x1="${menuX + 12}" y1="${menuY + 66}" x2="${menuX + mw - 12}" y2="${menuY + 66}" stroke="${C.line}"/>`;
  s += `<rect x="${menuX + 4}" y="${menuY + 70}" width="${mw - 8}" height="54" rx="8" fill="${C.pill}"/>`;
  s += T(menuX + 20, menuY + 96, 'Export all feedback', { size: 16, weight: 700, fill: C.blue2 });
  s += T(menuX + 20, menuY + 116, "Incl. Resolved, Closed, Fixed, Won't Fix", { size: 12.5, fill: C.sub });
  return render('screenshot-2-button', 1280, 800, s);
}

// ---------- Screenshot 3: the markdown you get ----------
function ss3() {
  let s = `<rect width="1280" height="800" fill="${C.page}"/>`;
  s += T(80, 96, 'Clean, structured Markdown — nothing lost', { size: 40, weight: 800, fill: C.ink });
  s += T(80, 140, 'File path, line range, highlighted diff, code suggestions, the comment and every reply.', { size: 20, fill: C.sub });

  const x = 80, y = 190, w = 1120, h = 500;
  s += card(x, y, w, h, 16, '#ffffff');
  let cy = y + 44;
  s += T(x + 32, cy, `# PR Feedback (PR !${D.prNum}) — 3 threads (all statuses)`, { size: 17, weight: 700, mono: true, fill: C.ink }); cy += 40;
  s += T(x + 32, cy, `## ${D.file1} — lines 5-6  ·  Active`, { size: 15, mono: true, weight: 700, fill: C.blue2 }); cy += 30;
  s += T(x + 32, cy, 'Highlighted code', { size: 14, weight: 700, fill: C.sub }); cy += 12;
  const cb = codeBlock(x + 32, cy, w - 64, [
    { t: 'plain', x: '  5      "on_failure": [' },
    { t: 'del', x: `- 6          "${D.mailOld}"` },
    { t: 'add', x: `+ 6          "${D.mailNew}"` },
    { t: 'plain', x: '  7      ],' }
  ]); s += cb.svg; cy += cb.h + 26;
  s += T(x + 32, cy, 'Suggested change', { size: 14, weight: 700, fill: C.sub }); cy += 12;
  const cb2 = codeBlock(x + 32, cy, w - 64, [
    { t: 'del', x: `- 6      "${D.mailOld}"` },
    { t: 'add', x: `+ 6      "${D.mailNew}"` }
  ]); s += cb2.svg; cy += cb2.h + 30;
  s += `<rect x="${x + 32}" y="${cy - 18}" width="4" height="72" rx="2" fill="${C.line}"/>`;
  s += T(x + 48, cy, D.rev1, { size: 15, weight: 700, fill: C.ink }) + T(x + 160, cy, '2026-05-12T00:57Z', { size: 12.5, fill: C.faint }); cy += 24;
  s += T(x + 48, cy, 'Please point these alerts at the on-call distribution list.', { size: 15, fill: C.ink }); cy += 34;
  s += replyArrow(x + 40, cy - 12, 16, C.faint);
  s += T(x + 68, cy, `Reply — ${D.rev2}`, { size: 15, weight: 700, fill: C.ink }) + T(x + 290, cy, '2026-05-12T07:24Z', { size: 12.5, fill: C.faint }); cy += 24;
  s += T(x + 68, cy, 'Good catch — updated in the latest push.', { size: 15, fill: C.ink });
  return render('screenshot-3-markdown', 1280, 800, s);
}

// ---------- Screenshot 4: hand it to your AI agent ----------
function ss4() {
  let s = `<rect width="1280" height="800" fill="${C.page}"/>`;
  s += T(80, 96, 'Hand it to your AI coding agent', { size: 40, weight: 800, fill: C.ink });
  s += T(80, 140, 'Paste the Markdown into your AI coding assistant — and let it implement every review comment.', { size: 20, fill: C.sub });

  const lx = 80, ly = 210, lw = 470, lh = 470;
  s += card(lx, ly, lw, lh, 16, '#ffffff');
  s += T(lx + 24, ly + 40, D.md, { size: 15, weight: 700, mono: true, fill: C.blue2 });
  s += `<line x1="${lx}" y1="${ly + 56}" x2="${lx + lw}" y2="${ly + 56}" stroke="${C.line}"/>`;
  const mdLines = [
    `## ${D.file1} — lines 5-6 · Active`, '', 'Highlighted code',
    `- "${D.mailOld}"`, `+ "${D.mailNew}"`, '',
    `${D.rev1}:`, 'Point alerts at the on-call list.', '',
    `## ${D.file2} — line 88 · Active`, `${D.rev2}:`, 'Rename run_ts ->', 'run_start_ts.'
  ];
  mdLines.forEach((l, i) => {
    const col = l.startsWith('+') ? C.green : l.startsWith('-') ? C.red : l.startsWith('##') ? C.blue2 : l.endsWith(':') ? C.ink : C.sub;
    s += T(lx + 24, ly + 88 + i * 27, l, { size: 13.5, mono: true, fill: col, weight: l.startsWith('##') ? 700 : 400 });
  });

  s += arrow(590, ly + 200, 80, 60, C.blue2);

  const rx = 710, ry = 210, rw = 490, rh = 470;
  s += card(rx, ry, rw, rh, 16, '#ffffff');
  s += `<circle cx="${rx + 34}" cy="${ry + 36}" r="14" fill="${C.blue2}"/>`;
  s += `<path d="M${rx + 27} ${ry + 36} l5 5 l9 -10" stroke="#fff" stroke-width="3" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`;
  s += T(rx + 58, ry + 42, 'AI Coding Agent', { size: 17, weight: 700, fill: C.ink });
  s += `<line x1="${rx}" y1="${ry + 62}" x2="${rx + rw}" y2="${ry + 62}" stroke="${C.line}"/>`;
  s += T(rx + 24, ry + 96, 'Applying 8 review comments from the PR…', { size: 14.5, weight: 600, fill: C.ink });
  const tasks = [
    'Updated failure-alert recipients',
    'Updated warning-threshold recipients',
    'Renamed run_ts -> run_start_ts',
    'Removed temporary debug logging',
    'Applied suggested config change',
    'Simplified the status query'
  ];
  tasks.forEach((t, i) => {
    const ty = ry + 132 + i * 46;
    s += check(rx + 24, ty, 22, C.green);
    s += T(rx + 58, ty + 17, t, { size: 14, fill: C.ink });
  });
  s += `<rect x="${rx + 24}" y="${ry + rh - 54}" width="${rw - 48}" height="34" rx="8" fill="${C.pill}"/>`;
  s += T(rx + rw / 2, ry + rh - 32, 'All comments addressed — ready to push', { size: 13.5, weight: 600, fill: C.blue2, anchor: 'middle' });
  return render('screenshot-4-ai', 1280, 800, s);
}

// ---------- Screenshot 5: how it works + features ----------
function ss5() {
  let s = `<rect width="1280" height="800" fill="${C.page}"/>`;
  s += T(80, 96, 'How it works', { size: 40, weight: 800, fill: C.ink });
  s += T(80, 140, 'Three steps. No setup, no API key, no data leaves your browser.', { size: 20, fill: C.sub });
  const steps = [
    ['1', 'Open the Files view', 'Go to your PR and open the Files tab (all changes).'],
    ['2', 'Click Export feedback', 'Pick unresolved only, or all threads incl. resolved.'],
    ['3', 'Paste into your AI agent', 'The Markdown is on your clipboard and downloaded.']
  ];
  steps.forEach((st, i) => {
    const x = 80 + i * 375, y = 190, w = 345, h = 220;
    s += card(x, y, w, h, 16, '#ffffff');
    s += `<circle cx="${x + 46}" cy="${y + 52}" r="26" fill="url(#ig)"/>`;
    s += T(x + 46, y + 61, st[0], { size: 26, weight: 800, fill: '#fff', anchor: 'middle' });
    s += T(x + 28, y + 118, st[1], { size: 21, weight: 700, fill: C.ink });
    wrapText(st[2], 30).forEach((ln, j) => { s += T(x + 28, y + 152 + j * 26, ln, { size: 15, fill: C.sub }); });
  });
  const fy = 460, fx = 80, fw = 1120, fh = 240;
  s += card(fx, fy, fw, fh, 16, '#ffffff');
  s += T(fx + 32, fy + 46, "What's inside every export", { size: 20, weight: 700, fill: C.ink });
  const feats = [
    'Exact file path', 'Line number & range', 'Highlighted diff (+/-)',
    'Code suggestions', 'Comment + all replies', 'Author & timestamp',
    'Resolved / Closed threads', 'Copies to clipboard + .md'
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
  s += T(x, cy, `## ${t.file} — ${t.loc}  ·  ${t.status}`, { size: 12.5, mono: true, weight: 700, fill: t.status === 'Resolved' ? C.faint : C.blue2 }); cy += 20;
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
  let s = `<rect width="1280" height="800" fill="${C.page}"/>`;
  s += T(80, 96, 'Every thread — in one Markdown file', { size: 40, weight: 800, fill: C.ink });
  s += T(80, 140, 'Multiple files, multiple code highlights and suggestions, every comment and reply — one export.', { size: 20, fill: C.sub });

  const cx = 64, cy0 = 172, cw = 1152, ch = 596;
  s += card(cx, cy0, cw, ch, 16, '#ffffff');
  s += T(cx + 32, cy0 + 44, '# PR Feedback (PR !' + D.prNum + ') — 6 threads (all statuses)', { size: 16, weight: 700, mono: true, fill: C.ink });
  s += `<line x1="${cx + 32}" y1="${cy0 + 58}" x2="${cx + cw - 32}" y2="${cy0 + 58}" stroke="${C.line}"/>`;

  const colW = 524, col1 = cx + 32, col2 = cx + 32 + colW + 40, top = cy0 + 84;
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
  s += `<defs><linearGradient id="fade" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffffff" stop-opacity="0"/><stop offset="1" stop-color="#ffffff" stop-opacity="1"/></linearGradient></defs>`;
  s += `<rect x="${cx + 1}" y="${cy0 + ch - 70}" width="${cw - 2}" height="52" fill="url(#fade)"/>`;
  s += T(cx + cw / 2, cy0 + ch - 22, '…and 2 more threads', { size: 13, weight: 600, fill: C.faint, anchor: 'middle' });
  return render('screenshot-6-full-export', 1280, 800, s);
}

// ---------- Small promo tile 440x280 ----------
function tile() {
  let s = `<rect width="440" height="280" fill="url(#bg)"/>`;
  s += `<circle cx="390" cy="40" r="90" fill="#fff" opacity="0.06"/><circle cx="60" cy="250" r="70" fill="#fff" opacity="0.06"/>`;
  s += icon(28, 30, 72);
  s += T(116, 62, 'PR Feedback', { size: 30, weight: 800, fill: '#fff' });
  s += T(116, 92, 'to Markdown', { size: 30, weight: 800, fill: '#fff' });
  s += `<line x1="30" y1="150" x2="410" y2="150" stroke="#ffffff" opacity="0.25"/>`;
  s += T(30, 190, 'Export Azure DevOps PR', { size: 18, fill: '#dcebfe' });
  s += T(30, 216, 'review feedback for AI —', { size: 18, fill: '#dcebfe' });
  s += T(30, 242, 'in one click.', { size: 18, weight: 700, fill: '#ffffff' });
  return render('promo-small-440x280', 440, 280, s);
}

// ---------- Marquee 1400x560 ----------
function marquee() {
  let s = `<rect width="1400" height="560" fill="url(#bg)"/>`;
  s += `<circle cx="1230" cy="90" r="260" fill="#fff" opacity="0.05"/><circle cx="120" cy="520" r="200" fill="#fff" opacity="0.05"/>`;
  s += icon(80, 70, 72);
  s += T(170, 100, 'Azure DevOps PR Feedback', { size: 30, weight: 800, fill: '#fff' });
  s += T(170, 132, 'to Markdown — Export for AI', { size: 20, weight: 500, fill: '#cfe1fb' });
  s += T(80, 250, 'One click. Every comment,', { size: 46, weight: 800, fill: '#fff' });
  s += T(80, 306, 'code & suggestion.', { size: 46, weight: 800, fill: '#fff' });
  const bullets = ['Comments, suggestions & replies', 'Highlighted code + line numbers', 'Includes resolved threads', 'No API key · nothing leaves your browser'];
  bullets.forEach((b, i) => { const y = 372 + i * 40; s += check(80, y - 16, 22, '#7ee2a0'); s += T(116, y, b, { size: 19, fill: '#eaf3ff' }); });

  const dx = 830, dy = 120, dw = 490, dh = 340;
  s += card(dx, dy, dw, dh, 16, '#ffffff');
  s += T(dx + 24, dy + 40, D.md, { size: 15, weight: 700, mono: true, fill: C.blue2 });
  s += `<line x1="${dx}" y1="${dy + 56}" x2="${dx + dw}" y2="${dy + 56}" stroke="${C.line}"/>`;
  s += T(dx + 24, dy + 90, `## ${D.file1} — lines 5-6 · Active`, { size: 14, mono: true, weight: 700, fill: C.ink });
  const cb = codeBlock(dx + 24, dy + 104, dw - 48, [
    { t: 'del', x: `- "${D.mailOld}"` },
    { t: 'add', x: `+ "${D.mailNew}"` }
  ], { lh: 24, fs: 13.5 }); s += cb.svg;
  let yy = dy + 104 + cb.h + 34;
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
