<div align="center">

<img src="extension/icon128.png" width="96" height="96" alt="Azure DevOps PR Feedback to Markdown logo">

# Azure DevOps PR Feedback to Markdown

### Export every pull-request review comment — code highlights, suggestions & replies — to Markdown in **one click**, with **AI agent instructions built in**.

[![Website](https://img.shields.io/badge/Website-Live-3a9bef?logo=github)](https://hanif-mianjee.github.io/azure_devops_pr_feedback_extractor/)
[![Chrome Web Store](https://img.shields.io/badge/Chrome_Web_Store-Install-22C55E?logo=googlechrome&logoColor=white)](https://chromewebstore.google.com/detail/azure-devops-pr-feedback/apkmhfmedjpoofogdkbhidmmalccpoil)
[![Manifest V3](https://img.shields.io/badge/Manifest-V3-3a9bef)](extension/manifest.json)
[![No data collected](https://img.shields.io/badge/Privacy-No_data_collected-1a7f37)](#-privacy)
[![License: MIT](https://img.shields.io/badge/License-MIT-5c6b7a)](LICENSE)

<img src="store-assets/promo-marquee-1400x560.png" width="100%" alt="Azure DevOps PR Feedback to Markdown — one click, every comment, code & suggestion">

</div>

---

## 😖 The problem

Your AI agent wrote the code in minutes — then reviewers left a dozen comments across several files. Handing that feedback *back* to an AI coding agent (GitHub Copilot, Cursor, Claude, ChatGPT…) is painful. You end up **manually copying, one comment at a time**:

- the **file path** and **line numbers** the comment is on,
- the **highlighted code** the reviewer selected,
- any **code suggestions**,
- the **comment** itself and **every reply** in the thread.

Across a dozen threads and several files that's slow, error-prone, and easy to get wrong — and Azure DevOps has **no built-in export**. Files and resolved comments are collapsed out of view, and comments on lines between diff hunks don't show in the Files diff at all.

## ✨ The solution

This extension adds an **“Export feedback”** button to your PR header. Click it and it scrapes the whole review into a single, clean **Markdown** document — copied to your clipboard **and** downloaded as a `.md`. Every export starts with **ready-to-run instructions for your AI agent**, so you just paste it in — no prompt to write — and let **AI handle the AI-worthy parts of code review** for you.

<div align="center">
<img src="store-assets/screenshot-6-full-export.png" width="100%" alt="A Markdown export with multiple review threads, code highlights and suggestions across several files">
</div>

---

## 🎯 Features

- **Built-in AI agent instructions** — every export opens with a short brief telling the agent to deep-analyze first, act only on **Active** threads (resolved/closed are kept as context), change only what makes sense, keep docs in sync, and reply with a one-line summary per comment. Paste as-is.
- **One-click export** — a native-looking split button right in the PR header.
- **Unresolved, or everything** — main button exports Active/Pending threads; the dropdown exports **all**, including **Resolved, Closed, Fixed & Won’t Fix**.
- **Works from the Overview or Files tab** — both give the complete export.
- **Finds every comment** — opens collapsed files and collapsed/resolved threads, scrolls the whole review, and reaches comments on lines folded between diff hunks. No manual expanding or scrolling.
- **PR-level (general) comments included** — feedback on the pull request as a whole, not just on files.
- **Loses nothing** — per thread you get the exact **file path**, **line number/range**, the **highlighted diff** (with `+`/`−` markers), **code suggestions**, the **original comment** and **all replies**, with **authors & timestamps**.
- **Code blocks preserved verbatim** (fences + language intact).
- **Clipboard + `.md` download**, every time.
- **Zero setup** — no account, no API key, **no data leaves your browser**, no special permissions.

---

## 📸 Screenshots

| One button in your PR header | Clean, structured Markdown |
|---|---|
| ![Export button and dropdown](store-assets/screenshot-2-button.png) | ![Markdown output](store-assets/screenshot-3-markdown.png) |

| Hand it to your AI agent | How it works |
|---|---|
| ![Paste into an AI coding agent](store-assets/screenshot-4-ai.png) | ![Three steps](store-assets/screenshot-5-how.png) |

---

## 📦 Install

### From the Chrome Web Store

**[➕ Add to Chrome](https://chromewebstore.google.com/detail/azure-devops-pr-feedback/apkmhfmedjpoofogdkbhidmmalccpoil)** — install in one click (works in Chrome and Edge). Chrome keeps it updated automatically.

### Unpacked (developer mode)
1. Download / clone this repo.
2. Open `chrome://extensions` (or `edge://extensions`) and enable **Developer mode**.
3. Click **Load unpacked** and select the [`extension/`](extension/) folder.
4. Open any Azure DevOps pull request — the **Export feedback** button appears in the header.

Works on `https://*.visualstudio.com/*` and `https://dev.azure.com/*`.

---

## 🚀 Usage

1. Open your pull request on the **Overview** tab (or the **Files** tab).
2. Click **Export feedback** — or the **▾** for **Export all** (includes resolved threads).
3. The Markdown is on your clipboard and downloaded as `pr-feedback-<id>.md`. Paste it into your AI coding agent.

> **Tip:** both tabs give the complete export, including **PR-level (general) comments**. From the **Files** tab the extension briefly opens the Overview tab to read every thread (including ones on lines folded between diff hunks, which never render in the diff), comes back, expands every collapsed file, and follows any file's *"N other comment(s)"* link it still needs. Starting from **Overview** skips all that and is faster.

### What an export looks like

````markdown
# PR Feedback (PR !142) — 3 threads (all statuses)

**Instructions for the AI coding agent**

I have received code review feedback on this pull request; the threads are below. Please:

1. **Deep-analyze first.** Read each comment together with the referenced file, line range and highlighted code before changing anything.
2. **Act only on Active / unresolved threads.** If Resolved, Closed, Fixed or Won’t Fix threads appear below, do not re-implement them — use them as context and reference only.
3. **Implement each suggestion carefully, without breaking existing behavior.** A single comment may require multiple changes — they are listed separately inside the feedback.
4. **Change only what makes sense.** If a suggestion should not be applied, skip it and give a clear reason instead.
5. **Keep docs and code comments in sync.** If any logic changes, update the documentation and the surrounding code comments to match.
6. **When done, reply with a one-line, non-technical summary per addressed comment** (what was changed, or why it was skipped) so I can post it back to the reviewer.

---

## General comment  ·  Active

**Priya Patel** — 2026-05-12T00:41Z
> Please add a test for the retry path before merging.

---

## /src/config.json — lines 5-6  ·  Active

**Highlighted code**
```
  5      "on_failure": [
- 6          "oncall@example.com"
+ 6          "sre-team@example.com"
  7      ],
```

**Sam Carter** — 2026-05-12T00:57Z
> Please point these alerts at the on-call distribution list.

**↳ Reply — Priya Patel** — 2026-05-12T07:24Z
> Good catch — updated in the latest push.
````

---

## 🔒 Privacy

This extension is **100% local**. It reads the PR page you’re viewing (opening collapsed files and the PR’s own tabs for you, as you would by hand), builds Markdown in your browser, and copies/downloads it. It requests **no permissions**, has **no servers**, collects **no data**, and includes **no tracking or analytics**. See [`docs/privacy.html`](docs/privacy.html).

---

## 🛠️ How it works

A content script ([`extension/content.js`](extension/content.js)) detects Azure DevOps PR pages, injects the split button into the header, sweeps the Overview feed (and, from the Files tab, the Files pane too — expanding collapsed files and collapsed/resolved threads, and harvesting threads as the virtualized lists render them), then walks the rendered DOM to reconstruct each thread as Markdown (file path, line range, diff, suggestions, comments & replies). A tiny service worker ([`extension/background.js`](extension/background.js)) opens the welcome page on install/update. No build step — it’s plain JavaScript.

---

## 👩‍💻 Development

```
extension/            # the unpacked extension (load this in Chrome)
  manifest.json       # MV3 manifest
  content.js          # scraping + Markdown + the injected button
  background.js       # opens welcome.html on install/update
  welcome.html/.js    # minimal post-install welcome & how-to page
  icon*.png           # extension icons
store-assets/         # Chrome Web Store screenshots + promo tiles
  build-assets.js     # regenerate all store images (SVG -> PNG via sharp)
docs/                 # GitHub Pages landing site
CLAUDE.md             # project notes for AI coding agents (architecture, ADO DOM, gotchas)
```

Regenerate the store screenshots and promo tiles:

```bash
cd store-assets
npm install
npm run build
```

---

## 📝 Changelog

### 1.2.0

- Export from the **Overview** tab — it lists every thread.
- **Files** tab export is now complete: it expands every collapsed file (scrolling the whole pane), reads the Overview for threads the diff can't show, and follows a file's *"N other comment(s)"* link when needed.
- **PR-level (general) comments** are exported.
- Line numbers now match the PR's version of the file (comments on unchanged lines used to show the old file's numbers).
- Threads are ordered by file and line; the export warns when something could not be found or read.

### 1.1.0

- Built-in AI agent instructions, welcome page, Chrome Web Store release.

---

## 🤝 Contributing

Issues and PRs welcome: <https://github.com/hanif-mianjee/azure_devops_pr_feedback_extractor>

## 📄 License

[MIT](LICENSE) © Hanif Mianjee

---

<div align="center">
<sub>Azure DevOps pull request review comments → Markdown · export PR feedback · code review to AI · Copilot / Cursor / Claude ready</sub>
</div>
