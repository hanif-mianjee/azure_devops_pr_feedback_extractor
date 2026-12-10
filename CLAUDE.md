# CLAUDE.md — PR Feedback to Markdown (Azure DevOps & GitHub)

Chrome (MV3) extension that adds an **Export feedback** split button to Azure DevOps (ADO)
and GitHub (github.com, GitHub Enterprise Cloud `*.ghe.com`) pull-request pages and exports every review thread — file path, line range, highlighted
code, suggestions, comments, replies, PR-level comments — to one Markdown file, prefixed
with instructions for an AI coding agent. Copied to the clipboard and downloaded.

Plain JavaScript, **no build step**, **no permissions**, **no network requests**. Live on the
Chrome Web Store; marketing site on GitHub Pages (`docs/`).

## Invariants (public promises — don't break without the owner's decision)

- **No network requests and no `permissions`/`host_permissions`.** `docs/privacy.html`, the
  README and the store listing all promise this. Reading threads via the ADO REST API was
  considered and rejected for this reason — everything comes from the page DOM. (Opening a
  collapsed thread may make the *page* fetch its content — same as a user click.)
- Only interacts with the PR page the user is on (it may expand things, scroll, and switch
  between that PR's own Overview/Files tabs and single-file views — on GitHub its
  Conversation/Files changed tabs and the Comments side panel, which it restores — never anything else).
- Extension pages (`welcome.html`) use system fonts so nothing is fetched.

## Repo map

| Path | What |
|---|---|
| `extension/manifest.json` | MV3 manifest — **the version lives here** |
| `extension/core.js` | Shared, platform-neutral: Markdown helpers, collector/merge, `renderMarkdown`, sweep machinery, safe clicks, delivery |
| `extension/azure-devops.js` | ADO adapter (extraction, Overview/Files flow, header button) |
| `extension/github.js` | GitHub adapter (Conversation / Files changed / Comments panel, flow, header button) |
| `extension/content.js` | Entry: picks the adapter, split-button behaviour, SPA observer, exports |
| `extension/background.js` | Opens `welcome.html?reason=install\|update&v=<version>` |
| `extension/welcome.html/.js` | Welcome page; `WHATS_NEW` map (keyed `major.minor`) shown after updates |
| `docs/index.html`, `docs/privacy.html` | GitHub Pages marketing site + privacy policy |
| `store-assets/build-assets.js` | Generates store screenshots/tiles (SVG → PNG via sharp). **Edit text here, never the SVG/PNG**; then `cd store-assets && npm run build` |
| `CHROME_STORE_PUBLISHING_GUIDE.md` | Store listing copy (description, single purpose, permission/privacy answers), update steps, release notes |
| `README.md` | Marketing README + changelog. `extension/README.md` = detailed behaviour |
| `.claude/skills/ui-ux-pro-max` | Design skill used for the site/brand |
| `pr-feedback-extractor-v<version>.zip` | Store upload package, built in the repo root; git-ignored, delete once superseded |

There is no root `package.json` — npm is only used inside `store-assets/` (for sharp). The
extension itself has no dependencies.

## Code layout (modular — keep platforms separate)

The manifest loads `core.js` + **one** adapter + `content.js` per site (ADO matches →
`azure-devops.js`, GitHub matches → `github.js`). Content scripts share one global scope, so
the files talk through `globalThis.PRFeedback`: adapters push themselves onto
`PRFeedback.platforms`; `PRFeedback.current()` picks the one whose `matches()` is true.
**Never put platform-specific markup in `core.js`/`content.js`; never make one adapter depend
on the other.**

- **`core.js`** — `htmlToMarkdown` (calls the adapter's `markdownRule(el, tag)` first),
  `tidyMarkdown`, `diffLinesToBlock`, `highlightFromLines`; collector `collectThreads(root, col,
  inDiff)` (uses `adapter.threadsIn(root)`) — keys `id:<threadId>`, `c:<firstCommentId>`,
  `sig:<path>#<author>#<date>`; best `threadScore` wins, a `highlight.current` (live diff) beats a
  preview's; `collectedThreads` filters by status, sorts path → line (→ date for general
  comments if `adapter.sortGeneralByDate`); `renderMarkdown` (wording from `adapter.text`,
  title via `adapter.prLabel`); `buildMarkdown(doc, opts)`; `LIMITS`, `settle`, `waitFor`,
  `scrollParent`, `sweep`, `samePrUrl(href, prPath?)`, `clickInApp`, `submitInApp`,
  `goToTab(adapter, name)`; clipboard/download.
- **Adapter interface** — `name, matches, isPrPage, prView ('overview'|'files'|null), prId,
  prLabel, threadsIn, collect(includeResolved, opts) → {markdown,count,missing,overviewRead},
  findTab, tabReady, expandAll, markdownRule?, missingCount?, sortGeneralByDate?,
  text{missingNote?, generalSkipped, noThreads, missingButtonNote, menuUnresolved, menuAll,
  disabledTitle}, button{create(label) → {container,main,toggle,menu}, mountPoint() →
  {parent,before}|null, float?, dock?}`. Elements content.js looks up: `#pr-feedback-export`,
  `.pr-fx-main`, `.pr-fx-toggle`, `.pr-fx-label`, `#pr-feedback-menu`.
- **`azure-devops.js`** — ADO code moved verbatim from the 1.x `content.js`: extraction,
  `expandCollapsed`, Files-tab detours, `sweepTab`, `collect`, bolt split button.
- **`github.js`** — see "GitHub" below.
- **`content.js`** — `collectPRFeedback`/`extractPRFeedback`, `installSplitButton` (menu
  items + events; floating fallback if the adapter allows), `syncButtonState`, `ensureButton`
  + debounced `MutationObserver`, module exports for tests.

## Azure DevOps export flow

- **Overview tab:** sweep the activity feed (lists every thread incl. PR-level comments).
- **Files tab:** (1) open Overview and sweep it; (2) back to Files, expand every file card and
  sweep (twice if anything was expanded); (3) for each card still saying *"N other
  comment(s)"* whose threads weren't read, open its single-file view, read, return;
  (4) re-expand files. Every step degrades gracefully (falls back, never hangs, never reloads).
- **Other tabs** (Updates, Commits, Conflicts): button disabled.

## GitHub export flow (`github.js`)

- **Conversation** (`/o/r/pull/N`, internal view `'overview'`): sweep the page; each stop
  opens collapsed review threads (only unresolved unless "Export all" — `data-resolved` is
  known before opening) and "Load more…" timeline forms (`submitInApp`), waits for deferred
  thread bodies, harvests. Lists review threads, issue comments, review summaries.
- **Files changed** (`/pull/N/changes` or `/files`, `'files'`): (1) open the Comments side
  panel, switch view mode to *All*, sweep it, restore mode, close it if we opened it;
  (2) if no panel → Conversation tab round trip via the PR nav; (3) sweep the diff (nothing
  expanded) — inline threads give current line numbers (`highlight.current`).
- **Commits / Checks**: button disabled. GitHub Enterprise **Server** (custom domains) is not
  supported (would need host permissions).
- Authors are **logins** (views disagree on display names); dates normalised to
  `YYYY-MM-DDTHH:MM:SSZ`; minimized comments skipped; the PR description is not exported.

## Azure DevOps DOM reference (verified on real pages, Nov 2026)

| Thing | Selector / fact |
|---|---|
| PR tabs | `a.bolt-tab[role=tab]` with ids `__bolt-tab-overview`, `__bolt-tab-files`, … and href `…/pullrequest/<id>?_a=overview\|files\|updates\|commits`. Overview may also be no `_a` |
| Header / button anchor | `.repos-pr-header`, vote button `.repos-pr-header-vote-button` |
| Thread | `div.repos-discussion-thread`; one `div.repos-comment-viewer` per comment |
| Comment parts | author `span.font-weight-semibold.text-ellipsis` (fallback `.repos-comment-header-persona[aria-label]`), time `time.bolt-time-item[datetime]`, body `div.markdown-content.markdown-editor-preview` |
| Status / id | `button[aria-label^="State button "]` ("State button Active mode"); id from reply input class `threadId-<n>` |
| Suggested change | `div[id^=md-transform-replacement-]` / `.subtle-border` containing `.repos-summary-code-diff` rows |
| Overview feed | `table.activity-feed-list` (virtualized `bolt-list`) → `.bolt-card`; file threads have `.comment-file-header` (full path in `span.secondary-text.text-ellipsis`) + `.comment-file-diff-container` code preview; PR-level comments have neither |
| Files pane | `.repos-changes-viewer` (the scroller); card `.repos-summary-header` with `button.bolt-card-expand-button[aria-label=<path>][aria-expanded]` |
| Diff rows | `.repos-diff-contents-row`; gutters `span.repos-line-number[data-line]` (two = old, new; one for new/deleted files); `span.repos-line-content.added\|removed\|unchanged`; anchored lines carry screen-reader text `Commented N`; a thread renders in a row right after its last anchored line |
| Collapsed thread | `button.repos-editor-discussion-expand` (avatar only) |
| Folded region | `.repos-elliplis-row` (sic) — `aria-hidden`, **no controls**. Threads anchored inside never render in the Files diff; the card shows `.repos-summary-message a.bolt-link` "N other comment(s)" → `?_a=files&path=<file>` |
| Single-file view | `?_a=files&path=<file>`; Monaco (`.repos-diff-editor`, `.monaco-diff-editor`); threads in zone widgets (in DOM even off-screen); **no line numbers recoverable**; path in `.repos-compare-toolbar` |
| Back to all files | `button.repos-changes-explorer-tree-root-content` (repo name atop the file tree). The toolbar's **"All Changes" is the iteration picker dropdown, not a back button** |
| File tree threads | `.repos-file-explorer-tree-thread-item` (one per file thread — used for the "not found" warning) |

## GitHub DOM reference (verified on real ghe.com pages, Dec 2026)

React pages use CSS-module classes with hash suffixes (`diffEntry__YLOXdm`) — match the stable
prefix with `[class*="…"]`, prefer `data-testid` / `data-telemetry-action` / aria attributes.

| Thing | Selector / fact |
|---|---|
| PR header (both tabs) | `[class*="prc-PageHeader-PageHeader"]` containing `nav[aria-label="Pull request navigation"]` (tab links → `/o/r/pull/N`, `/commits`, `/checks`, `/changes`); actions `[class*="prc-PageHeader-Actions"]` ("Code" button) — button inserted first. Classic fallback `.gh-header-actions`; else floating |
| Conversation thread | `review-thread-collapsible.js-resolvable-timeline-thread-container[data-resolved]`; collapsed: no `open` class, chevron `button.review-thread-chevron[aria-expanded=false]`, body = `include-fragment` loaded on open (`data-deferred-content-url=…/threads/<id>`); thread id from parent `turbo-frame#review-thread-or-comment-id-<id>`; path `a.text-mono`; `.Label` "Resolved"/"Outdated" |
| Conversation code | `table.diff-table tr`: `td.blob-num[data-line-number]` ×2 (old, new), `td.blob-code-{addition,deletion,context,injected_context}` › `.blob-code-inner`; commented line = **last** row (rest is context); multi-line: `.js-multi-line-preview-start/end` (unverified) |
| Conversation comment | `.review-comment#discussion_r<id>`; author `a.author` (text "Name (login)", href `/login`); `relative-time[datetime]`; body `.js-comment-body` |
| PR-level / review | `.timeline-comment-group#issuecomment-<id>`; review `#pullrequestreview-<id>` (summary body `.comment-body` outside threads); PR body `#pullrequest-<id>` (ignored); "Load more" `form.js-ajax-pagination` (unverified) |
| Files changed thread | `[data-marker-id=<threadId>]` rendered **inside the anchored (last) row's** text cell; heading `[class*=inlineReviewThreadHeading]` "Comment on line R526" (L/R = old/new side); `[class*=ResolvableContainer]` "Resolved"; comments `[data-testid=review-thread] [id=r<id>]`, author `[data-testid=avatar-link]` (login), `.markdown-body` |
| Files changed rows | `tr[class*=diffLineRow]` › own `td[class*=DiffLineNumber]` ×2 (old, new; `emptyDiffLine` when absent), `td[class*=diffTextCell]` › `[class*=diffTextMarker]` (+/-), `[class*=diffTextInner]`; file path `[class*=diffEntry] h3[class*=file-name] code` (wrapped in U+200E marks) |
| Comments panel | toggle `button[data-telemetry-action="pull_requests.comments.toggle_panel"][aria-expanded]`; `#docked-side-panel-content`, scroller `.overflow-auto`; modes `button[data-telemetry-action="pull_requests.comments.view_{all,unresolved,mine}"][aria-pressed]`; thread `article` (path `a[class*=file-name]`, "Line N", `Resolved` label, `[class*=StaticDiffPreview] tr` = exactly the commented lines, comments `#paneldiscussion_r<id>`); `article#panelpullrequestreview-<id>` (nests its thread articles), `article#panelissuecomment-<id>`. Lists **every** thread incl. resolved/outdated; newest first |
| Identity | thread id: turbo-frame = `data-marker-id` (panel has none); first comment id `r<id>` identical in all three views → collector key `c:r<id>`. Issue comments `c:ic<id>`, reviews `c:rv<id>` |
| Line numbers | panel/Conversation show the line at the commented commit (e.g. 584); the diff shows the current one (R582) — the diff wins |

## Gotchas learned the hard way

1. **Comment boxes render empty first** (e.g. right after the export opens the Overview). A
   1.2 pre-release exported `**Unknown**` / `_(no text)_` because the first (empty) copy won the
   merge. Now: merge by `threadScore`, wait for on-screen empty viewers (`hasEmptyViewers`),
   and empty copies don't count as found. Tests must assert no `**Unknown**` / `_(no text)_`.
2. **The Files pane may not scroll until files are expanded** — re-resolve the scroller at
   every sweep step (choosing it up front made auto-expand work only on some PRs).
3. **Line numbers:** unchanged rows carry old *and* new numbers. Use the new (PR) number;
   if the selection contains removed lines, use the old numbers.
4. **Virtualization everywhere** (Overview feed, Files cards/diffs): harvest at every scroll
   stop and merge; restore scroll positions afterwards.
5. **Never let a click reload the page mid-export** — anchors go through `clickInApp`, which
   cancels any navigation the page didn't handle in-app. Only follow links into the same PR
   (`samePrUrl`).
6. **Everything is bounded** (rounds, steps, timeouts, detours) and observers/timers are
   always cleaned up.
7. Expanding by clicking can detach buttons mid-batch (re-render) — re-query each round,
   retry a still-collapsed button up to 3 times, count files by path.
8. **GitHub:** an inline thread lives *inside* its anchored row's cell — read row cells with
   `ownCells` (direct children), never `tr.querySelector`, or comment markup leaks into code.
9. **GitHub:** "Load more…" is a form submit — `clickInApp` would cancel it; use `submitInApp`.
10. **Refactors must keep ADO output byte-identical** — compare `buildMarkdown` on the ADO
    fixture against `git show <prev>:extension/…` before shipping.

## Testing (no test suite in the repo)

- Syntax: `for f in core azure-devops github content; do node --check extension/$f.js; done`.
- Headless: install `jsdom` in a **scratch dir** (not the repo). Create a `JSDOM(html, { url })`
  (an ADO URL or a `https://<x>.ghe.com/o/r/pull/N[/changes]` URL — the URL picks the adapter),
  set globals `window`, `document`, `location`, `Node`, `MutationObserver` and
  `globalThis.__PR_EXTRACT_NO_AUTORUN = true`, then require **in manifest order**
  `extension/core.js`, the adapter (`azure-devops.js` or `github.js`), then `extension/content.js`
  (its `module.exports`):
  - `buildMarkdown(document, { includeResolved })` — single pass over a snapshot.
  - `collectPRFeedback(includeResolved, { tabTimeoutMs })` — full flow.
  - `ensureButton()` / `installSplitButton()` — button placement.
- GitHub fixtures (`gh-conversation.html`, `gh-file-changes.html`, `gh-comment-sidebar.html`,
  `gh-header-pr.html`) are fragments: wrap them in `<body>`. Fake the panel toggle (inject the
  sidebar fragment on click) and the chevrons (inject a dummy `.review-comment`).
- Flow tests use a fake SPA: tab/link click handlers call `preventDefault()` and
  `history.pushState`, then render asynchronously; fake scrolling via `Object.defineProperty` on `scrollTop`/`scrollHeight`/
  `clientHeight`; simulate virtualization, collapsed cards, lazily-filled comment boxes.
  (jsdom logs "Not implemented: navigation" when an anchor click isn't prevented.)
- Always assert: thread count, no duplicate `thread <id>`, no unreadable comments, final URL/tab.
- **Fixtures:** the owner saves live ADO DOM into repo-root `.html` files on request. They
  contain real names → ignored by `/*.html`; remind them to delete afterwards. Never put
  real names/orgs in committed files.

## Conventions

- Extension code is ES5-style (`var`, `function`, Promises) — keep it consistent.
- Comment any reliance on non-obvious ADO behaviour (why, not what).
- When behaviour changes, update **all** copies: `README.md` (features, usage, changelog),
  `extension/README.md`, `docs/index.html`, `extension/welcome.html`, `docs/privacy.html`
  (if data handling wording changes), `CHROME_STORE_PUBLISHING_GUIDE.md` (description,
  single purpose), `store-assets/build-assets.js` (+ `npm run build`).
- Brand: dark dev/IDE theme "pr-feedback→md" — bg `#0B1120`/`#0F172A`, card `#111A2E`,
  text `#F8FAFC`/`#94A3B8`, green `#22C55E`/`#4ADE80`, cyan `#38BDF8`; JetBrains Mono +
  IBM Plex Sans on the site only. Store images use neutral dummy data (`D` in build-assets.js).

## Releasing

1. Bump `extension/manifest.json` `version` (store rejects non-increasing versions); keep
   `store-assets/package.json` in step.
2. Add a `WHATS_NEW` line in `extension/welcome.js`, a README changelog entry, and release
   notes in the publishing guide.
3. Regenerate store images if any copy changed.
4. `cd extension && zip -r ../pr-feedback-extractor-v<version>.zip . -x "*.DS_Store" "icon.svg"`
   → Developer Dashboard → Package → Upload new package → Submit for review.
