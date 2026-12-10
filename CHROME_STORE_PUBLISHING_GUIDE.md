# Chrome Web Store Publishing Guide

Everything needed to publish **PR Feedback to Markdown — Azure DevOps & GitHub** on the Chrome Web Store. Copy-paste the values below into the Developer Dashboard.

✅ **Published & live:** <https://chromewebstore.google.com/detail/azure-devops-pr-feedback/apkmhfmedjpoofogdkbhidmmalccpoil>

Repo: <https://github.com/hanif-mianjee/pr-feedback-to-markdown>

---

## Table of Contents
1. [Pre-Publishing Checklist](#pre-publishing-checklist)
2. [Developer Account](#developer-account)
3. [Store Listing](#store-listing)
4. [Privacy](#privacy)
5. [Distribution](#distribution)
6. [Required Assets](#required-assets)
7. [Packaging & Submitting](#packaging--submitting)
8. [SEO / Discoverability](#seo--discoverability)

---

## Pre-Publishing Checklist

- [ ] Register a Chrome Web Store developer account ($5 one-time)
- [ ] Store images are generated (`cd store-assets && npm install && npm run build`)
- [ ] Privacy policy is hosted (GitHub Pages: `docs/privacy.html`)
- [ ] Extension tested unpacked (install + update open the welcome page; button works on the ADO Overview/Files tabs and the GitHub Conversation/Files changed tabs, on github.com and a *.ghe.com tenant)
- [ ] `extension/` zipped for upload (see [Packaging](#packaging--submitting))

---

## Developer Account

| Field | Value |
|-------|-------|
| Registration fee | $5 USD (one-time) |
| Publisher name | Hanif Mianjee |
| Max published items | 20 per account |

---

## Store Listing

### Extension name (max 75 chars)
```
PR Feedback to Markdown — Azure DevOps & GitHub · Export for AI
```
**Alternatives** (all keyword-front-loaded):
- `Export PR Feedback for Azure DevOps & GitHub (AI-ready Markdown)`
- `PR Review Feedback Exporter — Azure DevOps & GitHub to Markdown`

_(Before 2.0 the name was “Azure DevOps PR Feedback to Markdown — Export for AI”.)_

### Short name (max 12 chars)
```
PR Feedback
```

### Summary (max 132 chars)
```
Export Azure DevOps & GitHub PR review comments, diffs & suggestions to AI-ready Markdown — agent instructions built in.
```

### Detailed description
```
Turn Azure DevOps and GitHub pull request review feedback into AI-ready Markdown — in one click, with instructions for your AI agent built in.

THE PROBLEM
Your AI agent (GitHub Copilot, Cursor, Claude, ChatGPT) wrote the code in minutes — then reviewers left twenty comments across a dozen files. Handing that feedback back to the agent means manually copying every thread, one comment at a time: the file path, the line numbers, the highlighted code, any code suggestions, the comment, and every reply. That is slow and error-prone — and neither Azure DevOps nor GitHub has a built-in export. Files and resolved comments are collapsed out of view, and some comments (on lines between diff hunks, or on code that has since changed) don’t even show in the Files diff.

THE SOLUTION
This extension adds an “Export feedback” button to your pull request header. Click it and the entire code review is scraped into a single, clean Markdown document — copied to your clipboard AND downloaded as a .md file. Paste it into your AI agent as-is and the review implements itself.

BUILT-IN AI AGENT INSTRUCTIONS
Every export starts with ready-to-run instructions, so there is no prompt to write. Your agent will:
• Deep-analyze each comment and the referenced code before editing
• Act only on Active threads — resolved or closed threads in the export are kept as context
• Implement every suggestion carefully, without breaking existing behavior
• Apply only what makes sense — and give a clear reason when it skips a suggestion
• Keep documentation and code comments in sync with logic changes
• Draft a one-line, non-technical reply per comment for you to post back to reviewers

WHAT YOU GET (per thread)
• Exact file path
• Line number and range
• The highlighted code, with +/- diff markers and line numbers
• Code suggestions (Azure DevOps “Suggested change” blocks and GitHub suggestions)
• The original comment and every reply
• Author names and timestamps
• Code blocks preserved verbatim (fences + language intact)
• PR-level (general) comments and GitHub review summaries, not just comments on files

WORKS WHERE YOUR CODE LIVES
• Azure DevOps (dev.azure.com and *.visualstudio.com)
• GitHub (github.com) and GitHub Enterprise Cloud (*.ghe.com)

NEVER MISS A COMMENT
• Works from the Overview / Conversation tab or the Files tab — both give the complete export
• Every collapsed file and collapsed/resolved/outdated thread is opened automatically — no manual expanding or scrolling
• Finds comments the Files diff never shows (lines hidden between diff hunks on Azure DevOps; resolved and outdated threads on GitHub)

UNRESOLVED — OR EVERYTHING
• Main button: export unresolved threads (Active / Pending on Azure DevOps)
• Dropdown: export ALL threads, including Resolved (and Closed, Fixed and Won’t Fix on Azure DevOps)

PRIVATE BY DESIGN
• No account, no sign-in, no API key
• No servers — everything runs locally in your browser
• No data collection, no tracking, no analytics
• Requests no special permissions beyond running on your Azure DevOps and GitHub pages

HOW TO USE
1. Open your pull request (the Azure DevOps Overview tab or GitHub Conversation tab lists every thread; the Files tab works too)
2. Click “Export feedback” (or the dropdown for “Export all”)
3. Paste the Markdown into your AI coding agent

Perfect for developers who ship AI-generated code on Azure DevOps, Azure Repos or GitHub and want code review feedback flowing straight back into their AI coding assistant — Copilot, Cursor, Claude, ChatGPT or any agent that reads Markdown.

Open source: https://github.com/hanif-mianjee/pr-feedback-to-markdown
```

### Category
```
Developer Tools
```

### Language
```
English
```

### Homepage URL
```
https://hanif-mianjee.github.io/pr-feedback-to-markdown/
```

### Support URL
```
https://github.com/hanif-mianjee/pr-feedback-to-markdown/issues
```

### Mature content
```
No
```

---

## Privacy

### Single purpose description
```
This extension has one purpose: to export the review feedback on an Azure DevOps or GitHub pull request to a Markdown file. On a pull request’s Overview / Conversation or Files tab it adds an “Export feedback” button that expands the collapsed files and threads on the page (on GitHub, also opening the page’s Comments panel) and reads the review comment threads rendered there — file path, line numbers, highlighted code, code suggestions, comments and replies — and produces a single Markdown document that is copied to the clipboard and downloaded, so the user can hand it to an AI coding assistant.
```

### Permission justifications

The manifest declares **no `permissions` and no `host_permissions`**. It only runs content scripts on Azure DevOps and GitHub hosts via `content_scripts.matches`. Chrome surfaces those match patterns as host permissions:

**`https://*.visualstudio.com/*` and `https://dev.azure.com/*`**
```
The content script must run on Azure DevOps / Azure Repos pull request pages to add the “Export feedback” button and read the review comment threads rendered on the page. These are the only domains where Azure DevOps pull requests are hosted. The extension does not run anywhere else and sends no data off the page.
```

**`https://github.com/*` and `https://*.ghe.com/*`** (added in 2.0.0)
```
The content script must run on GitHub and GitHub Enterprise Cloud (*.ghe.com) pull request pages to add the “Export feedback” button and read the review comment threads rendered on the page. It only activates on /<owner>/<repo>/pull/<number> pages, does nothing on other GitHub pages, and sends no data off the page.
```

> **Heads-up for 2.0.0:** these new match patterns widen the extension’s site access, so Chrome disables the extension for existing users after the update until they accept the new access (“Read and change your data on github.com and *.ghe.com”). Mention GitHub support in the release notes so users know why.

There is **no** `tabs`, `storage`, `scripting`, `activeTab`, or `downloads` permission. The welcome page is opened with `chrome.tabs.create` (no permission required) and downloads use a standard anchor element.

### Remote code
```
No, I am not using remote code. All JavaScript is bundled in the extension package. Nothing is fetched or eval’d at runtime.
```

### Data usage — does your extension collect user data?
```
No.
```
The extension reads the page the user is already viewing and produces a Markdown file locally. It transmits nothing, stores nothing remotely, and has no analytics.

| Data type | Collected? |
|-----------|-----------|
| PII, health, financial, authentication | No |
| Personal communications | No (PR text is processed locally into a file the user downloads; never transmitted) |
| Location, web history, user activity | No |
| Website content | No (read locally, written to a local file only) |

**Certifications** (check all): data usage is accurate; complies with Developer Program Policies / Limited Use; does not sell data; does not use data for unrelated purposes; not used for creditworthiness/lending.

### Privacy policy URL
```
https://hanif-mianjee.github.io/pr-feedback-to-markdown/privacy.html
```

---

## Distribution

| Field | Value |
|-------|-------|
| Pricing | Free |
| In-app purchases | No |
| Visibility | Public (use Unlisted for beta) |
| Regions | All regions |

---

## Required Assets

All generated by `store-assets/build-assets.js` (`npm run build`). Chrome wants **24-bit PNG, no alpha, square corners, full bleed** for screenshots/tiles.

### Store icon
| Size | File |
|------|------|
| 128×128 | `extension/icon128.png` |

(16/32/48 are bundled in the extension via the manifest.)

### Screenshots (1280×800) — upload up to 5, in this order
| # | File | Shows |
|---|------|-------|
| 1 | `store-assets/screenshot-1-hero.png` | “Twenty review comments? One click. One file. Done.” |
| 2 | `store-assets/screenshot-2-button.png` | The one-click split button + dropdown |
| 3 | `store-assets/screenshot-3-markdown.png` | Agent-ready Markdown with built-in instructions |
| 4 | `store-assets/screenshot-4-ai.png` | “Paste it. The review implements itself.” |
| 5 | `store-assets/screenshot-5-how.png` | Three steps, zero setup + feature list |

_(`screenshot-6-full-export.png` is an alternative full multi-thread export view.)_

### Promotional tiles
| Type | Size | File |
|------|------|------|
| Small tile (required) | 440×280 | `store-assets/promo-small-440x280.png` |
| Marquee (optional, for featuring) | 1400×560 | `store-assets/promo-marquee-1400x560.png` |

---

## Packaging & Submitting

Zip the **contents** of `extension/` (not the parent folder):

```bash
cd extension
zip -r ../pr-feedback-extractor-v2.0.0.zip . -x "*.DS_Store" "icon.svg"
```

Then in the [Developer Dashboard](https://chrome.google.com/webstore/devconsole):
1. **Add new item** → upload the zip.
2. Fill in the **Store listing** and **Privacy** fields from this document.
3. Upload the icon, screenshots, and promo tiles.
4. Set **Distribution** to Free / Public / All regions.
5. **Submit for review.**

| Stage | Duration |
|-------|----------|
| Review | 1–3 business days (typical) |
| After approval | 30 days to publish before the draft reverts |

### Publishing an update (the listing is already live)

1. Bump `"version"` in `extension/manifest.json` (the store rejects a package whose version isn't higher than the live one), and add a line for it to `WHATS_NEW` in `extension/welcome.js`.
2. If any copy or image changed, update the listing fields from this document and re-upload the regenerated images (`cd store-assets && npm run build`).
3. Zip as above, then in the Developer Dashboard open the item → **Package** → **Upload new package**.
4. **Submit for review.** Existing users get the update automatically once it is approved; the welcome page opens for them with the what's-new line.

### Release notes — 2.0.0

Use for the GitHub release / dashboard notes:

```text
• New: GitHub support — github.com and GitHub Enterprise Cloud (*.ghe.com)
• Export from the Conversation or Files changed tab: every review thread (incl. resolved and outdated), review summaries and PR-level comments, with file, line range, highlighted code and suggestions
• From Files changed, the Comments panel is read (and restored) and current line numbers are taken from the diff
• Chrome asks once to allow the extension on GitHub after this update
```

### Release notes — 1.2.0

Use for the GitHub release / dashboard notes:

```text
• Export from the Overview tab — it lists every thread
• Files tab export is now complete: every collapsed file is expanded automatically, and comments on lines hidden between diff hunks are found too
• PR-level (general) comments are included
• Line numbers match the PR's version of the file
• The export warns when something could not be found or read
```

---

## SEO / Discoverability

Chrome Web Store search weights the **name** and **description** most. This listing front-loads the terms people actually search:

- **Primary keywords:** `Azure DevOps`, `GitHub`, `GitHub Enterprise`, `pull request`, `PR feedback`, `PR comments`, `code review`, `export`, `Markdown`, `AI`, `AI coding agent`.
- **Long-tail:** “export azure devops pr comments”, “azure devops code review to markdown”, “pr feedback for copilot / cursor / claude”, “azure repos review export”, “export github pr review comments”, “github pull request comments to markdown”, “apply code review feedback with AI”, “AI generated code review workflow”.

Tips:
- Keep the **name** keyword-rich (done) and the **summary** benefit-first (done).
- Repeat core keywords naturally in the first 2 lines of the description (the store previews them).
- Ship **5 screenshots** and the **marquee** — listings with full media rank and convert better.
- Link the GitHub repo and GitHub Pages site (backlinks + credibility).
- Encourage early ratings/reviews — they strongly affect ranking.
- Do **not** put trademarks (Copilot, Cursor, Claude) in the name; using them in the description as compatibility/use-cases is fine.
