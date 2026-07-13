# Azure DevOps PR Feedback to Markdown

A minimal Chrome extension (Manifest V3) that adds an **Export feedback** button to
Azure DevOps pull requests and downloads all review comments as a single Markdown
file — with **instructions for your AI coding agent built in**, ready to paste as-is.

> This is the unpacked extension. For the project overview, screenshots, and the
> Chrome Web Store publishing guide, see the [repository root](../README.md).

Every export begins with a short set of instructions telling the AI agent how to work
through the feedback (deep-analyze first, act only on Active threads, change only what
makes sense, keep docs in sync, and reply with a one-line summary per comment). Then each
thread is exported with:

- exact **file path**
- **line number / range**
- the **highlighted code** (with `+`/`-` diff markers and line numbers)
- **code suggestions** ("Suggested change" widgets, rendered as a diff)
- the **original comment** and **all replies**, with author names and timestamps
- code blocks kept **verbatim**

## Install (unpacked)

1. Open `chrome://extensions` in Chrome (or Edge: `edge://extensions`).
2. Toggle **Developer mode** on (top-right).
3. Click **Load unpacked** and select this `extension/` folder.
4. Open any Azure DevOps pull request, e.g.
   `https://dev.azure.com/<org>/<project>/_git/<repo>/pullrequest/<id>?_a=files`.
   The **Export feedback** split button appears in the PR header, next to *Approve*.

On install and after every update, a **welcome page** opens automatically with a quick
walkthrough.

The content script matches `https://*.visualstudio.com/*` and `https://dev.azure.com/*`
and only activates on `/pullrequest/<id>` pages. No special permissions are requested.

## Use

- **Export feedback** (main button) → downloads **unresolved** threads (Active / Pending).
- **▾ dropdown** → **Export all feedback** → includes **Resolved, Closed, Fixed, Won't Fix**.

### Which view to use

The button is only **active on the Files diff view** (`?_a=files`) and is shown **disabled**
on the Overview tab.

| View | URL | Result |
|---|---|---|
| **All files** (recommended) | `…?_a=files` | Full export: file path + line/range + highlighted code + comments |
| **Single file** | `…?_a=files&path=/src/app.ts` | File path + comments/replies. Line & highlighted code are **not** captured here — the single-file view renders the diff in a Monaco editor without the line-row markup. |
| **Overview** | `…/pullrequest/<id>` | Button disabled |

**Use the all-files view** (click *Files*, don't drill into one file) for the complete
export with code context.

Either action copies the Markdown to your clipboard **and** downloads it as
`pr-feedback-<PRid>.md` (or `-all.md`). Open the console to see the Markdown logged too.

### Resolved threads are expanded automatically

Resolved/collapsed threads render only as a small **avatar button**
(`repos-editor-discussion-expand`). Before scraping, the extension **clicks every one of
them** (looping until none remain) so their full content renders — that's why the button
briefly shows *Expanding…*. So **Export all** captures Resolved / Closed / Fixed / Won't
Fix threads without any manual step.

## Important: run it on the Files view, expanded

Azure DevOps **virtualizes** the diff — only files/threads currently rendered are in the
page DOM. Before exporting:

- Use the **Files** tab (it has the file/line/code context the Overview tab lacks).
- **Expand all files** so their threads (and the collapsed avatars) are present in the DOM.
- The extension then auto-expands every collapsed avatar it finds.

If the button reports fewer threads than the header's comment count, some were still
virtualized (scrolled off-screen). Scroll through the diff so they render, then retry.

## Files

- `manifest.json` — MV3 manifest (content script + background worker, no permissions).
- `content.js` — auto-detects the PR page, injects the split button, and does the scraping
  + Markdown conversion.
- `background.js` — service worker; opens `welcome.html` on install/update.
- `welcome.html` / `welcome.js` — minimal post-install welcome & how-to page.
- `icon*.png`, `icon.svg` — extension icons.
