# PR Feedback to Markdown — Azure DevOps & GitHub

A minimal Chrome extension (Manifest V3) that adds an **Export feedback** button to
Azure DevOps and GitHub pull requests and downloads all review comments as a single Markdown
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
- **code suggestions** ("Suggested change" widgets / GitHub suggestions, rendered as a diff)
- the **original comment** and **all replies**, with author names and timestamps
- code blocks kept **verbatim**

## Install (unpacked)

1. Open `chrome://extensions` in Chrome (or Edge: `edge://extensions`).
2. Toggle **Developer mode** on (top-right).
3. Click **Load unpacked** and select this `extension/` folder.
4. Open any pull request, e.g.
   `https://dev.azure.com/<org>/<project>/_git/<repo>/pullrequest/<id>` or
   `https://github.com/<owner>/<repo>/pull/<number>` (also `https://<tenant>.ghe.com/…`).
   The **Export feedback** split button appears in the PR header — next to *Approve* on
   Azure DevOps, next to *Code* on GitHub (floating bottom-right if GitHub's header isn't found).

On install and after every update, a **welcome page** opens automatically with a quick
walkthrough (after an update it also says what's new — see `WHATS_NEW` in `welcome.js`).

The content scripts match `https://*.visualstudio.com/*` and `https://dev.azure.com/*`
(active on `/pullrequest/<id>` pages) and `https://github.com/*` / `https://*.ghe.com/*`
(active on `/<owner>/<repo>/pull/<number>` pages). No special permissions are requested.
GitHub Enterprise Server on a custom domain is not supported.

## Use

- **Export feedback** (main button) → downloads **unresolved** threads (Active / Pending).
- **▾ dropdown** → **Export all feedback** → includes **Resolved, Closed, Fixed, Won't Fix**
  (on GitHub: resolved threads).

## Azure DevOps

### Which view to use

The button is **active on the Overview and Files tabs** and shown **disabled** on the
others (Updates, Commits).

| View | URL | Result |
|---|---|---|
| **Overview** | `…/pullrequest/<id>` | **Every** thread: file path + line/range + highlighted code + comments, plus PR-level comments and threads on lines outside the diff hunks |
| **All files** | `…?_a=files` | The same complete export: it briefly opens the **Overview** tab to read every thread, comes back, expands every collapsed file and reads the diff, and opens any file's *"N other comment(s)"* view it still needs |
| **Single file** | `…?_a=files&path=/src/app.ts` | Same as All files, but you return to the all-files view afterwards |

Both give the complete export. Starting from **Overview** is faster — no tab switching and
no file expanding.

Either action copies the Markdown to your clipboard **and** downloads it as
`pr-feedback-<PRid>.md` (or `-all.md`). Open the console to see the Markdown logged too,
plus a short log line per tab (files found / expanded, threads collected).

### Everything collapsed is expanded automatically

Before reading anything, the extension **sweeps the tab top to bottom** — the button shows
*Scanning Overview… N%* / *Scanning files… N%* — and at every step:

- **Files tab:** clicks every **collapsed file card** (Azure DevOps collapses most files by
  default), so no manual expanding or scrolling is needed. The scroll pane is looked up at
  every step, because it often only becomes scrollable once the files are expanded. If any
  files were expanded, the pane is swept a second time to catch diffs that were still
  loading on the first pass.
- **Both tabs:** clicks every collapsed thread **avatar button**
  (`repos-editor-discussion-expand`) so resolved threads render — **Export all** captures
  Resolved / Closed / Fixed / Won't Fix without any manual step.
- Harvests the threads that rendered. Azure DevOps **virtualizes** both lists (rows unmount
  once scrolled away), so threads are collected as the sweep passes them and merged —
  a thread seen on both tabs appears once.

Your scroll position is restored afterwards; expanded files stay expanded.

### PR-level (general) comments

Comments on the pull request as a whole (not on a file) are exported as
`## General comment` sections, listed first. They only appear on the **Overview** tab,
which is why a Files-tab export reads it too.

### Why the Files tab also reads the Overview

A thread anchored to lines that sit in a folded "…" region between diff hunks has no
place to render in the Files diff, and that region has no control to unfold it — the
file's card only shows an info bar: *"N other comment(s)"*. PR-level comments never
appear there either. So a Files-tab export:

1. Opens the **Overview** tab and reads every thread (with line numbers and code).
2. Returns to **Files**, expands every file and reads the diff.
3. For any card still showing *"N other comment(s)"* whose threads were not found yet,
   follows that link to the file's single-file view (which shows every thread of the
   file), reads it, and returns to all files via the repository root in the file tree.
   Threads read only this way have no line number (that view doesn't expose one).

Each step falls back safely: if a tab or link can't be opened, or would reload the page
instead of switching in place, it is skipped (a reload is cancelled) and the export
continues with what it has. The file tree lists every file thread, so when it lists more
than were found, the export adds a ⚠️ note at the top and the button shows
*Exported N ⚠*; if the Overview couldn't be read, a note says general comments are not
included. The console shows a `[PR feedback]` line per step.

On the Overview tab, make sure the activity filter is set to **Show everything** — threads
it hides are not on the page.

## GitHub (github.com and GitHub Enterprise Cloud `*.ghe.com`)

The button is **active on the Conversation and Files changed tabs** and shown **disabled**
on Commits and Checks.

| View | URL | Result |
|---|---|---|
| **Conversation** | `…/pull/<n>` | **Every** review thread (incl. resolved and outdated), review summaries and PR-level comments |
| **Files changed** | `…/pull/<n>/changes` (or `/files`) | The same complete export: it opens the **Comments** side panel to read every thread, restores it, then reads the diff |

- **Conversation:** the page is swept top to bottom. GitHub collapses resolved and outdated
  threads and loads their content only when opened, so the export opens them — unresolved
  ones always, resolved ones for **Export all** — and clicks any *"Load more…"* button of a
  long timeline. A *"Load more…"* that would reload the page is cancelled and skipped.
- **Files changed:** the diff only shows threads on lines that are still in it, so the
  export opens GitHub's **Comments** panel (switching it to *All* if needed), reads every
  thread, review summary and PR-level comment there, then puts the panel back as it was.
  It then sweeps the diff: threads visible there give their **current** line numbers (the
  panel shows the line from the commit the comment was made on). If the panel can't be
  opened, the export reads the Conversation tab instead and returns.
- Authors are exported as **GitHub logins**. Hidden (minimized) comments are left out.
- PR-level comments and review summaries are exported as `## General comment` sections,
  in the order they were written. The PR description itself is not exported.
- Threads are matched across views by thread id and first-comment id, so each appears once.
- If the Comments panel's extra filters hide some threads, they are not on the page —
  clear the filters and export again.

## Files

- `manifest.json` — MV3 manifest (content script + background worker, no permissions).
- `core.js` — shared, platform-neutral code: HTML → Markdown, the thread collector (merges
  every rendering of a thread), Markdown assembly, sweep machinery, clipboard + download.
- `azure-devops.js` — Azure DevOps adapter: DOM extraction, the Overview/Files export flow,
  the header button.
- `github.js` — GitHub adapter: Conversation / Files changed / Comments panel extraction,
  the export flow, the header button.
- `content.js` — entry point: picks the adapter for the site, wires the split button,
  keeps it present across SPA navigations. The manifest loads `core.js` + one adapter +
  `content.js` per site.
- `background.js` — service worker; opens `welcome.html` on install/update.
- `welcome.html` / `welcome.js` — minimal post-install welcome & how-to page.
- `icon*.png`, `icon.svg` — extension icons.
