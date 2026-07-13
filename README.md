<div align="center">

<img src="extension/icon128.png" width="96" height="96" alt="Azure DevOps PR Feedback to Markdown logo">

# Azure DevOps PR Feedback to Markdown

### Export every pull-request review comment — code highlights, suggestions & replies — to Markdown in **one click**, ready for your AI coding agent.

[![Website](https://img.shields.io/badge/Website-Live-3a9bef?logo=github)](https://hanif-mianjee.github.io/azure_devops_pr_feedback_extractor/)
[![Chrome Web Store](https://img.shields.io/badge/Chrome_Web_Store-Install-0a63c9?logo=googlechrome&logoColor=white)](#-install)
[![Manifest V3](https://img.shields.io/badge/Manifest-V3-3a9bef)](extension/manifest.json)
[![No data collected](https://img.shields.io/badge/Privacy-No_data_collected-1a7f37)](#-privacy)
[![License: MIT](https://img.shields.io/badge/License-MIT-5c6b7a)](LICENSE)

<img src="store-assets/promo-marquee-1400x560.png" width="100%" alt="Azure DevOps PR Feedback to Markdown — one click, every comment, code & suggestion">

</div>

---

## 😖 The problem

When you get a code review on an Azure DevOps pull request, handing that feedback to an AI coding agent (GitHub Copilot, Cursor, Claude, ChatGPT…) is painful. You end up **manually copying, one comment at a time**:

- the **file path** and **line numbers** the comment is on,
- the **highlighted code** the reviewer selected,
- any **code suggestions**,
- the **comment** itself and **every reply** in the thread.

Across a dozen threads and several files that's slow, error-prone, and easy to get wrong — and Azure DevOps has **no built-in export**. Resolved comments are even collapsed out of view.

## ✨ The solution

This extension adds an **“Export feedback”** button to your PR header. Click it and it scrapes the whole review into a single, clean **Markdown** document — copied to your clipboard **and** downloaded as a `.md` — so you can paste it straight into your AI agent and let **AI handle the AI-worthy parts of code review** for you.

<div align="center">
<img src="store-assets/screenshot-6-full-export.png" width="100%" alt="A Markdown export with multiple review threads, code highlights and suggestions across several files">
</div>

---

## 🎯 Features

- **One-click export** — a native-looking split button right in the PR header.
- **Unresolved, or everything** — main button exports Active/Pending threads; the dropdown exports **all**, including **Resolved, Closed, Fixed & Won’t Fix**.
- **Auto-expands** collapsed & resolved threads before scraping, so nothing is missed.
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
> _Coming soon_ — see [`CHROME_STORE_PUBLISHING_GUIDE.md`](CHROME_STORE_PUBLISHING_GUIDE.md).

### Unpacked (developer mode)
1. Download / clone this repo.
2. Open `chrome://extensions` (or `edge://extensions`) and enable **Developer mode**.
3. Click **Load unpacked** and select the [`extension/`](extension/) folder.
4. Open any Azure DevOps pull request — the **Export feedback** button appears in the header.

Works on `https://*.visualstudio.com/*` and `https://dev.azure.com/*`.

---

## 🚀 Usage

1. Open your pull request and go to the **Files** tab (all changes).
2. Click **Export feedback** — or the **▾** for **Export all** (includes resolved threads).
3. The Markdown is on your clipboard and downloaded as `pr-feedback-<id>.md`. Paste it into your AI coding agent.

> **Tip:** the button only activates on the Files view (`?_a=files`) and is disabled on the Overview tab. For full line + code context, use the **all-files** view rather than a single-file view.

### What an export looks like

````markdown
# PR Feedback (PR !142) — 3 threads (all statuses)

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

This extension is **100% local**. It reads the PR page you’re already viewing, builds Markdown in your browser, and copies/downloads it. It requests **no permissions**, has **no servers**, collects **no data**, and includes **no tracking or analytics**. See [`docs/privacy.html`](docs/privacy.html).

---

## 🛠️ How it works

A content script ([`extension/content.js`](extension/content.js)) detects Azure DevOps PR pages, injects the split button into the header, expands collapsed/resolved discussion threads, then walks the rendered DOM to reconstruct each thread as Markdown (file path, line range, diff, suggestions, comments & replies). A tiny service worker ([`extension/background.js`](extension/background.js)) opens the welcome page on install/update. No build step — it’s plain JavaScript.

---

## 👩‍💻 Development

```
extension/            # the unpacked extension (load this in Chrome)
  manifest.json       # MV3 manifest
  content.js          # scraping + Markdown + the injected button
  background.js       # opens welcome.html on install/update
  welcome.html/.js    # animated post-install welcome page
  icon*.png           # extension icons
store-assets/         # Chrome Web Store screenshots + promo tiles
  build-assets.js     # regenerate all store images (SVG -> PNG via sharp)
docs/                 # GitHub Pages landing site
```

Regenerate the store screenshots and promo tiles:

```bash
cd store-assets
npm install
npm run build
```

---

## 🤝 Contributing

Issues and PRs welcome: <https://github.com/hanif-mianjee/azure_devops_pr_feedback_extractor>

## 📄 License

[MIT](LICENSE) © Hanif Mianjee

---

<div align="center">
<sub>Azure DevOps pull request review comments → Markdown · export PR feedback · code review to AI · Copilot / Cursor / Claude ready</sub>
</div>
