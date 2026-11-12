# CLAUDE.md — Azure DevOps PR Feedback to Markdown

Chrome (MV3) extension that adds an **Export feedback** split button to Azure DevOps (ADO)
pull-request pages and exports every review thread — file path, line range, highlighted
code, suggestions, comments, replies, PR-level comments — to one Markdown file, prefixed
with instructions for an AI coding agent. Copied to the clipboard and downloaded.

Plain JavaScript, **no build step**, **no permissions**, **no network requests**. Live on the
Chrome Web Store; marketing site on GitHub Pages (`docs/`).

## Invariants (public promises — don't break without the owner's decision)

- **No network requests and no `permissions`/`host_permissions`.** `docs/privacy.html`, the
  README and the store listing all promise this. Reading threads via the ADO REST API was
  considered and rejected for this reason — everything comes from the page DOM.
- Only interacts with the PR page the user is on (it may expand things, scroll, and switch
  between that PR's own Overview/Files tabs and single-file views — never anything else).
- Extension pages (`welcome.html`) use system fonts so nothing is fetched.

## Repo map

| Path | What |
|---|---|
| `extension/manifest.json` | MV3 manifest — **the version lives here** |
| `extension/content.js` | All export logic + the injected button (~1450 lines) |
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

## How `content.js` is organised (top → bottom)

1. **Markdown helpers** — `htmlToMarkdown`, `readDiffRow`, `renderSuggestion`, `tidyMarkdown`.
2. **Thread extraction** — `threadId`, `threadStatus`, `filePathFor`, `commentedRows` /
   `extractHighlight`, `extractComments`, `extractThread`.
3. **Collector** — `collectThreads(root, col, inDiff)` merges every pass. Threads are keyed by
   `id:<threadId>` and `sig:<path>#<author>#<date>`; the copy with the higher `threadScore`
   (readable author/text) wins. `collectedThreads` filters by status and sorts by
   path (PR-level first) then line.
4. **Markdown assembly** — `renderMarkdown` (title, ⚠️/ℹ️ notes, `agentPreamble`, sections);
   `buildMarkdown(doc, opts)` = synchronous single pass (used by tests/console).
5. **Sweep machinery** — caps/timeouts constants, `settle` (DOM quiet), `waitFor` (predicate),
   `expandCollapsed`, `scrollParent`, `sweep` (step through a scroll pane, harvesting).
6. **Files-tab detours** — "N other comment(s)" links → single-file view → back.
7. **Tab switching** — `samePrUrl`, `tabOfHref`, `findTab`, `goToTab`, `clickInApp`.
8. **Entry points** — `collectPRFeedback` (flow, returns `{markdown,count,missing,overviewRead}`),
   `extractPRFeedback` (= collect + clipboard + download).
9. **UI** — split button in `.repos-pr-header`, `prView()` enables it on Overview/Files only;
   `MutationObserver` re-injects it across SPA navigations.

## Export flow

- **Overview tab:** sweep the activity feed (lists every thread incl. PR-level comments).
- **Files tab:** (1) open Overview and sweep it; (2) back to Files, expand every file card and
  sweep (twice if anything was expanded); (3) for each card still saying *"N other
  comment(s)"* whose threads weren't read, open its single-file view, read, return;
  (4) re-expand files. Every step degrades gracefully (falls back, never hangs, never reloads).
- **Other tabs** (Updates, Commits, Conflicts): button disabled.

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

## Testing (no test suite in the repo)

- Syntax: `node --check extension/content.js`.
- Headless: install `jsdom` in a **scratch dir** (not the repo). Create a `JSDOM(html, { url })`,
  set globals `window`, `document`, `location`, `Node`, `MutationObserver` and
  `globalThis.__PR_EXTRACT_NO_AUTORUN = true`, then `require('extension/content.js')`:
  - `buildMarkdown(document, { includeResolved })` — single pass over a snapshot.
  - `collectPRFeedback(includeResolved, { tabTimeoutMs })` — full flow.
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
