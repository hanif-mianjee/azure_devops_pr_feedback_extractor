<div align="center">

<img src="extension/icon128.png" width="96" height="96" alt="PR Feedback to Markdown logo">

# PR Feedback to Markdown — Azure DevOps & GitHub

### Export every pull-request review comment on **Azure DevOps** or **GitHub** — code highlights, suggestions & replies — to Markdown in **one click**, with **AI agent instructions built in**.

[![Website](https://img.shields.io/badge/Website-Live-3a9bef?logo=github)](https://hanif-mianjee.github.io/pr-feedback-to-markdown/)
[![Chrome Web Store](https://img.shields.io/badge/Chrome_Web_Store-Install-22C55E?logo=googlechrome&logoColor=white)](https://chromewebstore.google.com/detail/azure-devops-pr-feedback/apkmhfmedjpoofogdkbhidmmalccpoil)
[![Manifest V3](https://img.shields.io/badge/Manifest-V3-3a9bef)](extension/manifest.json)
[![No data collected](https://img.shields.io/badge/Privacy-No_data_collected-1a7f37)](#-privacy)
[![License: MIT](https://img.shields.io/badge/License-MIT-5c6b7a)](LICENSE)

<img src="store-assets/promo-marquee-1400x560.png" width="100%" alt="PR Feedback to Markdown — Azure DevOps & GitHub — one click, every comment, code & suggestion">

</div>

---

## 😖 The problem

Your AI agent wrote the code in minutes — then reviewers left a dozen comments across several files. Handing that feedback *back* to an AI coding agent (GitHub Copilot, Cursor, Claude, ChatGPT…) is painful. You end up **manually copying, one comment at a time**:

- the **file path** and **line numbers** the comment is on,
- the **highlighted code** the reviewer selected,
- any **code suggestions**,
- the **comment** itself and **every reply** in the thread.

Across a dozen threads and several files that's slow, error-prone, and easy to get wrong — and neither Azure DevOps nor GitHub has a **built-in export** for it. Files and resolved comments are collapsed out of view, and comments on lines outside the diff (or on code that has since changed) don't show in the Files diff at all.

## ✨ The solution

This extension adds an **“Export feedback”** button to your PR header. Click it and it scrapes the whole review into a single, clean **Markdown** document — copied to your clipboard **and** downloaded as a `.md`. Every export starts with **ready-to-run instructions for your AI agent**, so you just paste it in — no prompt to write — and let **AI handle the AI-worthy parts of code review** for you.

<div align="center">
<img src="store-assets/screenshot-6-full-export.png" width="100%" alt="A Markdown export with multiple review threads, code highlights and suggestions across several files">
</div>

---

## 🎯 Features

- **Built-in AI agent instructions** — every export opens with a short brief telling the agent to deep-analyze first, act only on **Active** threads (resolved/closed are kept as context), change only what makes sense, keep docs in sync, and reply with a one-line summary per comment. Paste as-is.
- **One-click export** — a native-looking split button right in the PR header.
- **Unresolved, or everything** — main button exports unresolved threads (Active/Pending on Azure DevOps); the dropdown exports **all**, including **Resolved** (and on Azure DevOps **Closed, Fixed & Won’t Fix**).
- **Azure DevOps and GitHub** — `dev.azure.com` / `*.visualstudio.com`, `github.com` and GitHub Enterprise Cloud (`*.ghe.com`).
- **Works from the Overview / Conversation tab or the Files tab** — both give the complete export.
- **Finds every comment** — opens collapsed files and collapsed/resolved/outdated threads, scrolls the whole review, and reaches comments the diff can't show (lines folded between diff hunks on Azure DevOps; outdated threads on GitHub). No manual expanding or scrolling.
- **PR-level (general) comments included** — feedback on the pull request as a whole (and GitHub review summaries), not just on files.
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
4. Open any Azure DevOps or GitHub pull request — the **Export feedback** button appears in the header.

Works on `https://*.visualstudio.com/*`, `https://dev.azure.com/*`, `https://github.com/*` and `https://*.ghe.com/*` (GitHub Enterprise Cloud). GitHub Enterprise **Server** on a company’s own domain isn’t supported — the extension only runs on the sites listed above.

> **Updating from 1.x:** version 2.0 adds GitHub, so Chrome asks you once to allow the extension on `github.com` / `*.ghe.com` (it pauses the extension until you accept).

---

## 🚀 Usage

1. Open your pull request — on Azure DevOps the **Overview** tab, on GitHub the **Conversation** tab (or the **Files** / **Files changed** tab).
2. Click **Export feedback** — or the **▾** for **Export all** (includes resolved threads).
3. The Markdown is on your clipboard and downloaded as `pr-feedback-<id>.md`. Paste it into your AI coding agent.

> **Tip (Azure DevOps):** both tabs give the complete export, including **PR-level (general) comments**. From the **Files** tab the extension briefly opens the Overview tab to read every thread (including ones on lines folded between diff hunks, which never render in the diff), comes back, expands every collapsed file, and follows any file's *"N other comment(s)"* link it still needs. Starting from **Overview** skips all that and is faster.

> **Tip (GitHub):** the **Conversation** tab lists every review thread, review summary and PR-level comment; the export opens collapsed (resolved/outdated) threads and *“Load more…”* pages as it scrolls. From **Files changed** it briefly opens GitHub’s **Comments** panel to read every thread (resolved and outdated ones aren’t in the diff), closes it again, then reads the diff for current line numbers.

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

This extension is **100% local**. It reads the PR page you’re viewing (opening collapsed files, threads, the PR’s own tabs and GitHub’s Comments panel for you, as you would by hand), builds Markdown in your browser, and copies/downloads it. It runs only on Azure DevOps and GitHub pages, requests **no permissions**, has **no servers**, collects **no data**, and includes **no tracking or analytics**. See [`docs/privacy.html`](docs/privacy.html).

---

## 🛠️ How it works

The content scripts are split by platform: [`core.js`](extension/core.js) (Markdown, merging threads, scrolling/sweeping, clipboard & download), one adapter per host — [`azure-devops.js`](extension/azure-devops.js) and [`github.js`](extension/github.js) — and [`content.js`](extension/content.js) (the button and the SPA observer). Chrome loads only the adapter for the site you’re on. The adapter finds the PR page, sweeps the view that lists every thread (Azure DevOps Overview feed, GitHub Conversation timeline or Comments panel) and the Files diff — expanding collapsed files/threads and harvesting threads as virtualized lists render them — then walks the rendered DOM to reconstruct each thread as Markdown (file path, line range, diff, suggestions, comments & replies). A tiny service worker ([`extension/background.js`](extension/background.js)) opens the welcome page on install/update. No build step — it’s plain JavaScript.

---

## 👩‍💻 Development

```
extension/            # the unpacked extension (load this in Chrome)
  manifest.json       # MV3 manifest
  core.js             # shared: Markdown, thread collector, sweep machinery, delivery
  azure-devops.js     # Azure DevOps adapter (DOM, export flow, header button)
  github.js           # GitHub / GitHub Enterprise Cloud adapter
  content.js          # entry: picks the adapter, button behaviour, SPA observer
  background.js       # opens welcome.html on install/update
  welcome.html/.js    # minimal post-install welcome & how-to page
  icon*.png           # extension icons
store-assets/         # Chrome Web Store screenshots + promo tiles
  build-assets.js     # regenerate all store images (SVG -> PNG via sharp)
docs/                 # GitHub Pages landing site
CLAUDE.md             # project notes for AI coding agents (architecture, ADO & GitHub DOM, gotchas)
```

Regenerate the store screenshots and promo tiles:

```bash
cd store-assets
npm install
npm run build
```

---

## 📝 Changelog

### 2.0.0

- **GitHub support** — `github.com` and GitHub Enterprise Cloud (`*.ghe.com`): export from the **Conversation** or **Files changed** tab. Includes review threads (resolved and outdated too), review summaries and PR-level comments, with file, line range, highlighted code and suggestions.
- From **Files changed**, the export reads GitHub’s Comments panel (then restores it) and uses the diff’s current line numbers.
- Code split into a shared core plus one adapter per platform.
- Chrome asks once to allow the new GitHub sites after updating.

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

Issues and PRs welcome: <https://github.com/hanif-mianjee/pr-feedback-to-markdown>

## 📄 License

[MIT](LICENSE) © Hanif Mianjee

---

<div align="center">
<sub>Azure DevOps & GitHub pull request review comments → Markdown · export PR feedback · code review to AI · Copilot / Cursor / Claude ready</sub>
</div>
