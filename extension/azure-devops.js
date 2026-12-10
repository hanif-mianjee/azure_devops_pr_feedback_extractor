/*
 * PR Feedback to Markdown — Azure DevOps adapter
 * ----------------------------------------------
 * Everything that knows Azure DevOps (ADO) markup and flow. Shared pieces
 * (Markdown, collector, sweep, delivery) live in core.js; the button wiring
 * and SPA observer live in content.js.
 *
 * Works on two tabs:
 *   - Overview (recommended): the activity feed lists EVERY thread — including
 *     PR-level comments and threads on lines outside the diff hunks — each with
 *     its file path and a code preview.
 *   - Files: threads anchored to lines folded between diff hunks (and PR-level
 *     comments) never render in this diff, so the export first reads the
 *     Overview feed, switches back, then sweeps the pane — expanding every
 *     collapsed file and thread as it goes (ADO collapses most files and only
 *     renders the diffs of expanded cards near the viewport). A card whose
 *     threads are hidden shows "N other comment(s)"; if those threads are still
 *     missing, the export opens that file's single-file view, reads it and
 *     returns. Any step that can't run is skipped, and the export warns when
 *     the file tree lists threads that were not found.
 * Both views virtualize their lists, so threads are harvested while scrolling.
 */
(function (root) {
  'use strict';

  var PRFX = root.PRFeedback = root.PRFeedback || {};
  PRFX.platforms = PRFX.platforms || [];
  var core = PRFX.core;
  var L = core.LIMITS;
  var collectThreads = core.collectThreads;
  var settle = core.settle;
  var waitFor = core.waitFor;
  var sweep = core.sweep;
  var scrollParent = core.scrollParent;
  var clickInApp = core.clickInApp;

  // ---- markdown: inline "Suggested change" widget ---------------------------

  // Read a single diff row (used for highlighted code and inline suggestions).
  // Returns { marker: '+'/'-'/' ', num, oldNum, newNum: <int|null>, text }.
  // `num` is the first non-empty gutter; oldNum/newNum are the original and
  // modified (PR) file line numbers when they can be told apart.
  function readDiffRow(row) {
    var content = row.querySelector('span.repos-line-content');
    if (!content) return null;
    var marker = ' ';
    if (/\bremoved\b/.test(content.className)) marker = '-';
    else if (/\badded\b/.test(content.className)) marker = '+';

    var clone = content.cloneNode(true);
    Array.prototype.forEach.call(
      clone.querySelectorAll('.screen-reader-only, .line-icon'),
      function (n) { n.parentNode.removeChild(n); });
    var text = clone.textContent.replace(/\s+$/, '');

    // Line number = first non-empty gutter cell (left/original, else right/new).
    var num = null;
    var gutters = row.querySelectorAll('span.repos-line-number[data-line]');
    for (var i = 0; i < gutters.length; i++) {
      var d = gutters[i].getAttribute('data-line');
      if (d && d.trim() !== '') { num = parseInt(d, 10); break; }
    }
    var dm = content.getAttribute('data-mline');
    var doo = content.getAttribute('data-oline');
    if (num === null && (dm || doo)) num = parseInt(dm || doo, 10);

    // Two-column diffs put the original line number in the first gutter and
    // the modified one in the second (added rows leave the first empty,
    // removed rows the second). A new/deleted file has a single column.
    var cols = Array.prototype.map.call(
      row.querySelectorAll('span.repos-line-number'), function (g) {
        var v = (g.getAttribute('data-line') || '').trim();
        return v ? parseInt(v, 10) : null;
      });
    var oldNum = null, newNum = null;
    if (cols.length >= 2) { oldNum = cols[0]; newNum = cols[1]; }
    else if (cols.length === 1) { if (marker === '-') oldNum = cols[0]; else newNum = cols[0]; }
    if (newNum === null && dm) newNum = parseInt(dm, 10);
    if (oldNum === null && doo) oldNum = parseInt(doo, 10);

    return { marker: marker, num: num, oldNum: oldNum, newNum: newNum, text: text };
  }

  // Render an Azure DevOps inline "Suggested change" widget as a diff block.
  function renderSuggestion(wrapper) {
    var diff = wrapper.querySelector('.repos-summary-code-diff');
    if (!diff) return '';
    var lines = [];
    Array.prototype.forEach.call(
      diff.querySelectorAll('.repos-diff-contents-row'),
      function (r) { var ln = readDiffRow(r); if (ln) lines.push(ln); });
    if (!lines.length) return '';
    return '\n**Suggested change**\n```\n' + core.diffLinesToBlock(lines) + '\n```\n';
  }

  // htmlToMarkdown hook: the "Suggested change" widget inside a comment body.
  function markdownRule(el, tag) {
    if (tag === 'div' && el.querySelector('.repos-summary-code-diff') &&
        ((el.id && el.id.indexOf('md-transform-replacement-') === 0) ||
         /subtle-border/.test(el.className || ''))) {
      return renderSuggestion(el);
    }
    return null;
  }

  // ---- thread / comment extraction ----------------------------------------

  function threadId(thread) {
    var input = thread.querySelector('input[class*="threadId-"]');
    if (input) {
      var m = (input.className || '').match(/threadId-(\d+)/);
      if (m) return m[1];
    }
    return '';
  }

  function threadStatus(thread) {
    var btn = thread.querySelector('button[aria-label^="State button "]');
    if (btn) {
      return btn.getAttribute('aria-label')
        .replace(/^State button\s+/, '').replace(/\s+mode$/, '').trim();
    }
    var label = thread.querySelector('.bolt-dropdown-expandable-button-label');
    return label ? label.textContent.trim() : '';
  }

  // Single-file view: the path lives in the URL (?path=/lib/gfs.py) and the
  // compare toolbar, not in a per-thread card.
  // `path=/` (or none) is the all-files view; anything else is one file.
  function urlFilePath() {
    if (typeof location === 'undefined') return '';
    var m = (location.search || '').match(/[?&]path=([^&]+)/);
    if (!m) return '';
    var p;
    try { p = decodeURIComponent(m[1]); } catch (e) { p = m[1]; }
    return p === '/' ? '' : p;
  }

  function toolbarFilePath() {
    var tb = document.querySelector('.repos-compare-toolbar');
    if (!tb) return '';
    var p = tb.querySelector('.secondary-text.body-s.text-ellipsis') ||
            tb.querySelector('.body-s.secondary-text.text-ellipsis');
    var txt = p ? p.textContent.trim() : '';
    return /^\/.+\.\w+$/.test(txt) ? txt : '';
  }

  function singleFilePath() {
    return urlFilePath() || toolbarFilePath();
  }

  // Overview tab: each thread sits in a timeline card; file threads have a
  // .comment-file-header (path) and a code preview, PR-level comments don't.
  function overviewCard(thread) {
    var card = thread.closest('.bolt-card');
    return card && card.closest('.activity-feed-list') ? card : null;
  }

  function filePathFor(thread) {
    var card = thread.closest('.repos-summary-header');
    if (card) {
      var btn = card.querySelector('button.bolt-card-expand-button');
      if (btn && btn.getAttribute('aria-label')) return btn.getAttribute('aria-label').trim();
      var pathEl = card.querySelector('.body-s.secondary-text.text-ellipsis');
      if (pathEl) return pathEl.textContent.trim();
    }
    var ov = overviewCard(thread);
    if (ov) {
      var hdr = ov.querySelector('.comment-file-header');
      if (!hdr) return '';     // PR-level (general) comment
      var full = hdr.querySelector('span.secondary-text.text-ellipsis');
      if (full && full.textContent.trim()) return full.textContent.trim();
      var link = hdr.querySelector('.comment-file-header-link');
      return link ? link.textContent.trim() : '';
    }
    return singleFilePath();   // single-file (Monaco) view fallback
  }

  // "Commented N" screen-reader marker on a diff row's line-number cell, or null.
  function commentedNum(row) {
    var sr = Array.prototype.slice
      .call(row.querySelectorAll('span.screen-reader-only'))
      .find(function (s) { return /^\s*Commented\s+\d+/.test(s.textContent); });
    return sr ? parseInt(sr.textContent.match(/Commented\s+(\d+)/)[1], 10) : null;
  }

  // Diff rows the thread is anchored to (each carries a "Commented N" marker).
  function commentedRows(thread) {
    var rows = [];
    // Files view: the thread renders as a diff row right after its lines.
    var discussionRow = thread.closest('.repos-diff-contents-row');
    if (discussionRow) {
      var row = discussionRow.previousElementSibling;
      var n;
      while (row && (n = commentedNum(row)) !== null) {
        rows.unshift({ row: row, commentedNum: n });
        row = row.previousElementSibling;
      }
      return rows;
    }
    // Overview: the card shows a code preview with the anchored lines marked.
    var ov = overviewCard(thread);
    var preview = ov && ov.querySelector('.comment-file-diff-container');
    if (!preview) return rows;
    Array.prototype.forEach.call(
      preview.querySelectorAll('.repos-diff-contents-row'), function (r) {
        var c = commentedNum(r);
        if (c !== null) rows.push({ row: r, commentedNum: c });
      });
    return rows;
  }

  // Recover the selected (highlighted) lines of a thread and its line range.
  function extractHighlight(thread) {
    var rows = commentedRows(thread);
    if (!rows.length) return null;

    var lines = rows.map(function (entry) {
      return readDiffRow(entry.row) ||
        { marker: ' ', num: null, oldNum: null, newNum: null, text: '' };
    });
    // A selection containing removed lines lives on the original file;
    // otherwise report the PR's (modified) line numbers — the code the agent
    // will open. Unchanged rows carry both numbers, which can differ a lot.
    var left = lines.some(function (l) { return l.marker === '-'; });
    var nums = [];
    lines.forEach(function (ln, i) {
      var picked = left ? (ln.oldNum != null ? ln.oldNum : ln.newNum)
                        : (ln.newNum != null ? ln.newNum : ln.oldNum);
      if (picked == null) picked = ln.num != null ? ln.num : rows[i].commentedNum;
      ln.num = picked;
      nums.push(picked);
    });

    return {
      startLine: Math.min.apply(null, nums),
      endLine: Math.max.apply(null, nums),
      lines: lines
    };
  }

  function extractComments(thread) {
    var viewers = thread.querySelectorAll(':scope div.repos-comment-viewer');
    var comments = [];
    for (var i = 0; i < viewers.length; i++) {
      var v = viewers[i];
      var authorEl = v.querySelector('span.font-weight-semibold.text-ellipsis');
      var author = authorEl ? authorEl.textContent.trim() : '';
      if (!author) {
        var persona = v.querySelector('.repos-comment-header-persona[aria-label]');
        author = persona ? persona.getAttribute('aria-label').trim() : 'Unknown';
      }
      var timeEl = v.querySelector('time.bolt-time-item');
      var dateISO = timeEl ? (timeEl.getAttribute('datetime') || '') : '';
      var body = v.querySelector('div.markdown-content.markdown-editor-preview');
      var bodyMd = body ? core.htmlToMarkdown(body) : '';
      comments.push({ author: author, dateISO: dateISO, isReply: i > 0, bodyMd: bodyMd });
    }
    return comments;
  }

  function extractThread(thread) {
    return {
      threadId: threadId(thread),
      status: threadStatus(thread) || 'Active',
      filePath: filePathFor(thread),
      highlight: extractHighlight(thread),
      comments: extractComments(thread)
    };
  }

  // Every thread rendered under `root` (skipping threads with no comment box).
  function threadsIn(root) {
    var out = [];
    Array.prototype.forEach.call(
      root.querySelectorAll('div.repos-discussion-thread'), function (el) {
        if (!el.querySelector('.repos-comment-viewer')) return;
        out.push(extractThread(el));
      });
    return out;
  }

  // A comment box that hasn't rendered its content yet (ADO fills them in
  // asynchronously, e.g. right after the Overview tab opens): no author, no
  // timestamp, no text.
  function viewerIsEmpty(v) {
    return !v.querySelector('div.markdown-content, span.font-weight-semibold.text-ellipsis, ' +
      '.repos-comment-header-persona, time');
  }

  function hasEmptyViewers() {
    return Array.prototype.some.call(document.querySelectorAll('div.repos-comment-viewer'),
      function (v) { return viewerIsEmpty(v) && core.inViewport(v); });
  }

  // Readable threads of `path` collected so far that the all-files diff never
  // showed (an empty shell doesn't count — it still needs reading).
  function hiddenThreadsCollected(col, path) {
    return col.order.filter(function (k) {
      var t = col.items[k];
      return !col.inDiff[k] && t.filePath === path && core.isReadable(t);
    }).length;
  }

  // Files tab only: the file-explorer tree lists every thread under its file,
  // including ones the diff never renders (anchored to lines hidden between
  // hunks). More tree entries than harvested threads → some feedback is only
  // reachable from the Overview tab.
  function unrenderedThreadCount(doc, col) {
    var listed = doc.querySelectorAll('.repos-file-explorer-tree-thread-item').length;
    var fileThreads = col.order.filter(function (k) { return col.items[k].filePath; }).length;
    return Math.max(0, listed - fileThreads);
  }

  function missingCount(doc, col, view) {
    return view === 'files' ? unrenderedThreadCount(doc, col) : 0;
  }

  // ---- expanding -------------------------------------------------------------

  // Click everything collapsed that hides feedback, repeating until nothing is
  // left (expanding a file can render further collapsed threads):
  //   - Files tab: collapsed file cards (ADO collapses most files by default).
  //   - Collapsed threads, incl. resolved ones, which render only as an avatar
  //     button (repos-editor-discussion-expand) until clicked.
  // A click can re-render the list, detaching buttons gathered for the same
  // round, so each round re-queries and skips detached ones; a button that is
  // still collapsed after a click is retried up to EXPAND_MAX_TRIES times.
  function expandCollapsed(view, state) {
    var sel = 'button.repos-editor-discussion-expand';
    if (view === 'files') {
      sel += ', .repos-summary-header button.bolt-card-expand-button[aria-expanded="false"]';
    }
    function round(n) {
      var btns = Array.prototype.filter.call(document.querySelectorAll(sel), function (b) {
        return !state.tries || (state.tries.get(b) || 0) < L.EXPAND_MAX_TRIES;
      });
      if (!btns.length || n >= L.EXPAND_MAX_ROUNDS) return Promise.resolve(state);
      btns.forEach(function (b) {
        if (!b.isConnected) return;
        var tries = state.tries ? (state.tries.get(b) || 0) : 0;
        if (state.tries) state.tries.set(b, tries + 1);
        try { b.click(); } catch (e) { return; }
        if (b.classList.contains('bolt-card-expand-button')) {
          var file = b.getAttribute('aria-label') || '';
          if (!state.fileSet[file]) { state.fileSet[file] = true; state.files++; }
        } else if (!tries) {
          state.threads++;
        }
      });
      return settle(document.body, 300, 3000).then(function () { return round(n + 1); });
    }
    return round(0);
  }

  // Back-compat console helper: expand collapsed threads (and, on the Files
  // tab, file cards) currently in the DOM. Resolves to the number clicked.
  function expandAllDiscussions() {
    return expandCollapsed(prView(), core.newExpandState()).then(function (s) {
      return s.files + s.threads;
    });
  }

  // ---- Files tab: threads on lines the diff doesn't show --------------------
  // A card whose threads sit on lines folded between hunks shows an info bar
  // with a link "N other comment(s)" to the file's single-file view, which
  // does render every thread of the file.

  // The file a link to this PR's single-file view opens, or ''.
  function linkFilePath(href) {
    var u = core.samePrUrl(href);
    var p = u ? u.searchParams.get('path') : '';
    return p && p !== '/' ? p : '';
  }

  function hiddenCommentLinks() {
    var out = [];
    Array.prototype.forEach.call(document.querySelectorAll(
      '.repos-summary-header .repos-summary-message a[href]'), function (a) {
      var m = (a.textContent || '').match(/(\d+)?\s*other\s+comments?\b/i);
      var path = m ? linkFilePath(a.getAttribute('href')) : '';
      if (path) out.push({ el: a, path: path, count: m[1] ? parseInt(m[1], 10) : 1 });
    });
    return out;
  }

  function recordHiddenLinks(state) {
    hiddenCommentLinks().forEach(function (l) {
      state.hidden[l.path] = Math.max(state.hidden[l.path] || 0, l.count);
    });
  }

  function findHiddenLink(path) {
    var l = hiddenCommentLinks().filter(function (x) { return x.path === path; })[0];
    return l ? l.el : null;
  }

  function onAllFilesView() {
    return prView() === 'files' && !urlFilePath() &&
      !!document.querySelector('.repos-summary-header');
  }

  // After a detour the file list is re-rendered (cards may be collapsed again
  // or scrolled away), so sweep — expanding as it goes — until the card's
  // link is rendered, and leave it on screen.
  function revealHiddenLink(path, col, state) {
    var link = findHiddenLink(path);
    if (link) return Promise.resolve(link);
    return sweep(function () {
      return scrollParent(document.querySelector('.repos-summary-header'));
    }, function () {
      return expandCollapsed('files', state).then(function () {
        collectThreads(document, col, true);
        return !!findHiddenLink(path);
      });
    }, null, true).then(function () { return findHiddenLink(path); });
  }

  // Back from a single-file view to all files via the file tree's repository
  // root button (not "All Changes" — that one picks the PR iteration).
  function backToAllFiles(timeoutMs) {
    if (onAllFilesView()) return Promise.resolve(true);
    var btn = document.querySelector('button.repos-changes-explorer-tree-root-content');
    if (!btn) {
      console.warn('[PR feedback] File tree root not found — cannot return to all files.');
      return Promise.resolve(false);
    }
    btn.click();
    return waitFor(onAllFilesView, timeoutMs || L.TAB_TIMEOUT_MS).then(function (ok) {
      return ok ? settle(document.body, 500, 5000).then(function () { return true; }) : false;
    });
  }

  // Follow one card's "other comments" link, harvest the single-file view,
  // and come back. Resolves true when back on the all-files view.
  function readHiddenFile(path, col, state, report) {
    report(path.split('/').pop(), null);
    return revealHiddenLink(path, col, state).then(function (link) {
      if (!link) {
        console.warn('[PR feedback] "Other comments" link for ' + path + ' not found.');
        return onAllFilesView();
      }
      if (!clickInApp(link)) {
        // The page didn't handle it in-app; don't try the other files either.
        console.warn('[PR feedback] "Other comments" link would reload the page — skipped.');
        state.noDetours = true;
        return onAllFilesView();
      }
      return waitFor(function () {
        return urlFilePath() === path &&
          !!document.querySelector('.repos-diff-editor, .monaco-diff-editor, .monaco-editor');
      }, state.timeoutMs).then(function (ok) {
        if (!ok) {
          console.warn('[PR feedback] Single-file view of ' + path + ' did not open.');
          return null;
        }
        state.detours = (state.detours || 0) + 1;
        // Threads render as editor zone widgets once the diff has loaded.
        return settle(document.body, 800, 8000)
          .then(function () { return expandCollapsed('single', state); })
          .then(function () { return waitFor(function () { return !hasEmptyViewers(); }, L.COMMENT_WAIT_MS); })
          .then(function () { collectThreads(document, col, false); });
      }).then(function () { return backToAllFiles(state.timeoutMs); });
    });
  }

  // Detour through the single-file view of every file whose "N other
  // comment(s)" are not collected yet (after reading the Overview they
  // usually are, and nothing is opened). Stops if the way back is lost.
  function readHiddenThreads(col, state, report) {
    var paths = Object.keys(state.hidden).filter(function (p) {
      return hiddenThreadsCollected(col, p) < state.hidden[p];
    }).slice(0, L.MAX_FILE_DETOURS);
    var chain = Promise.resolve(true);
    paths.forEach(function (p) {
      chain = chain.then(function (ok) {
        return ok && !state.noDetours ? readHiddenFile(p, col, state, report) : ok;
      });
    });
    return chain;
  }

  // Sweep one tab, expanding and harvesting into `col`. On the Files tab, if
  // files were expanded, sweep a second time: a diff that was still loading
  // when the first pass scrolled past it is picked up then.
  function sweepTab(view, col, state, report) {
    var anchorSel = view === 'overview' ? '.activity-feed-list' : '.repos-summary-header';
    var stage = view === 'overview' ? 'Overview' : 'files';
    function findScroller() { return scrollParent(document.querySelector(anchorSel)); }
    function visit() {
      var before = state.files;
      return expandCollapsed(view, state).then(function () {
        if (state.files === before) return null;
        // Freshly expanded diffs load asynchronously; wait (bounded) for spinners.
        return waitFor(function () { return !document.querySelector('.bolt-spinner'); },
          L.LOAD_TIMEOUT_MS);
      }).then(function () {
        // Don't read comment boxes that are still empty shells.
        return waitFor(function () { return !hasEmptyViewers(); }, L.COMMENT_WAIT_MS);
      }).then(function () {
        collectThreads(document, col, view === 'files' && !urlFilePath());
        if (view === 'files') recordHiddenLinks(state);
      });
    }
    function pass() {
      return sweep(findScroller, visit, function (f) { report(stage, f); });
    }
    var filesBefore = state.files;
    return pass().then(function () {
      if (view === 'files' && state.files > filesBefore) return pass();
      return null;
    }).then(function () {
      var hidden = Object.keys(state.hidden);
      console.log('%c[PR feedback] ' + stage + ' tab: ' +
        document.querySelectorAll('.repos-summary-header').length + ' file card(s), ' +
        state.files + ' expanded, ' + state.threads + ' collapsed thread(s) opened, ' +
        col.order.length + ' thread(s) collected so far' +
        (hidden.length ? '; "other comments" on: ' + hidden.join(', ') : '') + '.', 'color:#9c27b0');
    });
  }

  // ---- switching PR tabs ---------------------------------------------------

  // Which tab of *this* PR a link points to: 'overview', 'files' or null.
  function tabOfHref(href) {
    var u = core.samePrUrl(href);
    if (!u) return null;
    var a = (u.searchParams.get('_a') || '').toLowerCase();
    var p = u.searchParams.get('path');
    if (a === 'files') return p && p !== '/' ? null : 'files';
    if (a === '' || a === 'overview') return 'overview';
    return null;
  }

  // The PR's own tab-bar entry ('overview' | 'files'), or null. A tab that
  // links somewhere is accepted only if it links to that tab of this PR, so
  // nothing else on the page that happens to say "Files" is ever clicked.
  function findTab(name) {
    // ADO's PR tab bar: <a role="tab" id="__bolt-tab-overview" href="…?_a=overview">.
    var byId = document.getElementById('__bolt-tab-' + name);
    if (byId && (!byId.getAttribute('href') || tabOfHref(byId.getAttribute('href')) === name)) {
      return byId;
    }
    var label = name === 'overview' ? /^\s*overview\b/i : /^\s*files\b/i;
    var cands = document.querySelectorAll('[role="tab"], .bolt-tab, [role="tablist"] a[href]');
    for (var i = 0; i < cands.length; i++) {
      var t = cands[i];
      var href = t.getAttribute('href') || '';
      if (href) {
        var target = tabOfHref(href);
        if (target === name) return t;
        if (target || !/^[?#]/.test(href)) continue;   // another tab, or elsewhere
      }
      var text = (t.querySelector('.bolt-tab-text') || t).textContent || '';
      if (label.test(text)) return t;
    }
    return null;
  }

  function tabReady(name) {
    return name === 'overview'
      ? !!document.querySelector('.activity-feed-list')
      : !!document.querySelector('.repos-summary-header, .repos-changes-viewer');
  }

  // ---- export flow -----------------------------------------------------------

  // Async: gather every thread, expanding collapsed files/threads and
  // harvesting as they render, then build the Markdown.
  //   - Overview tab: sweep the activity feed (it lists every thread,
  //     including PR-level comments).
  //   - Files tab: 1) read the Overview feed (PR-level comments exist only
  //     there), 2) come back and expand + sweep all files, 3) for any card
  //     saying "N other comment(s)" whose threads are still missing, open its
  //     single-file view, harvest, and return. Every step falls back
  //     gracefully, so the export always completes with what was found.
  // Resolves to { markdown, count, missing, overviewRead }.
  // opts: { expand: false } scrapes only what is rendered right now;
  //       { onProgress(fraction|null, stage) } reports progress.
  function collect(includeResolved, opts) {
    opts = opts || {};
    var startView = opts.view || prView() || 'files';
    var col = core.newCollector();
    var state = core.newExpandState();
    state.timeoutMs = opts.tabTimeoutMs || L.TAB_TIMEOUT_MS;
    var overviewRead = false;
    function report(stage, f) { if (opts.onProgress) opts.onProgress(f, stage); }
    var work;
    if (opts.expand === false) {
      collectThreads(document, col, startView === 'files' && !urlFilePath());
      work = Promise.resolve();
    } else if (startView === 'files') {
      report('Overview', null);
      work = core.goToTab(adapter, 'overview', opts.tabTimeoutMs).then(function (ok) {
        if (!ok) {
          console.warn('[PR feedback] Could not open the Overview tab — continuing on the Files tab.');
          return null;
        }
        return sweepTab('overview', col, state, report).then(function () { overviewRead = true; });
      }).then(function () {
        report('files', null);
        return core.goToTab(adapter, 'files', opts.tabTimeoutMs);
      }).then(function () {
        return urlFilePath() ? backToAllFiles() : true;   // started in a single-file view
      }).then(function () {
        var v = prView();
        return v ? sweepTab(v, col, state, report) : null;
      }).then(function () {
        return onAllFilesView() ? readHiddenThreads(col, state, report) : null;
      }).then(function () {
        // Coming back from a single-file view re-renders the file list with
        // cards collapsed; leave every file expanded, as the sweep did.
        return state.detours && onAllFilesView() ? expandCollapsed('files', state) : null;
      });
    } else {
      work = sweepTab(startView, col, state, report);
    }
    return work.then(function () {
      var view = prView() || startView;
      var missing = missingCount(document, col, view);
      if (missing) {
        console.warn('[PR feedback] ' + missing + ' thread(s) are listed in the file tree but were not found.');
      }
      var threads = core.collectedThreads(col, includeResolved);
      return {
        markdown: core.renderMarkdown(threads, {
          includeResolved: includeResolved, view: view, missing: missing,
          overviewRead: overviewRead,
          generalSkipped: startView === 'files' && !overviewRead && opts.expand !== false
        }),
        count: threads.length,
        missing: missing,
        overviewRead: overviewRead
      };
    });
  }

  // ---- page detection --------------------------------------------------------

  function matches() {
    if (typeof location === 'undefined') return false;
    var h = (location.hostname || '').toLowerCase();
    return h === 'dev.azure.com' || /\.visualstudio\.com$/.test(h);
  }

  function isPrPage() {
    return typeof location !== 'undefined' && /\/pullrequest\/\d+/.test(location.pathname);
  }

  // Which PR tab is showing: 'overview' (the default tab: no ?_a, or
  // ?_a=overview), 'files' (?_a=files), or null for tabs without review threads
  // (Updates, Commits, …) where the button is present but disabled.
  function prView() {
    if (!isPrPage()) return null;
    var m = (location.search || '').match(/[?&]_a=([^&#]*)/);
    var tab = m ? m[1].toLowerCase() : '';
    if (tab === 'files') return 'files';
    if (tab === '' || tab === 'overview') return 'overview';
    return null;
  }

  function prId() {
    if (typeof location === 'undefined') return null;
    var m = (location.pathname || '').match(/pullrequest\/(\d+)/i);
    return m ? m[1] : null;
  }

  // ---- button (ADO "bolt" split button next to the vote button) --------------

  function injectStyles() {
    if (document.getElementById('pr-feedback-styles')) return;
    var css = [
      '#pr-feedback-export { position: relative; }',
      '#pr-feedback-menu {',
      '  position: absolute; top: calc(100% + 4px); right: 0; min-width: 300px;',
      '  z-index: 10000; padding: 4px 0; border-radius: 4px;',
      '  background: var(--callout-background-color, var(--background-color, #fff));',
      '  color: var(--text-primary-color, #201f1e);',
      '  border: 1px solid var(--callout-border-color, rgba(0,0,0,.15));',
      '  box-shadow: 0 3.2px 7.2px rgba(0,0,0,.28), 0 .6px 1.8px rgba(0,0,0,.22);',
      '}',
      '#pr-feedback-menu[hidden] { display: none; }',
      '.pr-fx-menu-item {',
      '  display: block; width: 100%; text-align: left; padding: 8px 14px;',
      '  background: none; border: 0; cursor: pointer; color: inherit;',
      '  font: inherit; white-space: nowrap; box-sizing: border-box;',
      '}',
      '.pr-fx-menu-item:hover {',
      '  background: var(--component-menu-selected-item-background, rgba(0,0,0,.08));',
      '}',
      '.pr-fx-menu-sub { display:block; font-size:11px; opacity:.7; margin-top:2px; }',
      '@media (prefers-color-scheme: dark) {',
      '  #pr-feedback-menu { background:#2d2d30; color:#f3f2f1; border-color:rgba(255,255,255,.15); }',
      '  .pr-fx-menu-item:hover { background:rgba(255,255,255,.1); }',
      '}'
    ].join('\n');
    var style = document.createElement('style');
    style.id = 'pr-feedback-styles';
    style.textContent = css;
    (document.head || document.documentElement).appendChild(style);
  }

  function icon(name, size) {
    return '<span class="fluent-icons-enabled"><span aria-hidden="true" class="left-icon ' +
      'flex-noshrink fabric-icon ms-Icon--' + name + ' ' + (size || 'medium') + '"></span></span>';
  }

  // Where the button goes: before the vote (Approve) button in the PR header.
  function mountPoint() {
    var header = document.querySelector('.repos-pr-header');
    if (!header) return null;
    var voteBtn = header.querySelector('.repos-pr-header-vote-button');
    var titleRow = header.querySelector('.repos-pr-title-row');
    var row = voteBtn ? voteBtn.parentNode : (titleRow ? titleRow.parentNode : null);
    return row ? { parent: row, before: voteBtn || null } : null;
  }

  // Build the split button's DOM (content.js wires up its behaviour). The
  // pr-fx-* classes are what content.js looks up; the rest is ADO styling.
  function createButton(busyLabel) {
    injectStyles();

    var container = document.createElement('div');
    container.id = 'pr-feedback-export';
    container.className = 'bolt-split-button flex-stretch inline-flex-row';

    var main = document.createElement('button');
    main.type = 'button';
    main.className = 'bolt-split-button-main bolt-button enabled bolt-focus-treatment pr-fx-main';
    main.setAttribute('role', 'button');
    main.title = 'Download unresolved PR feedback as Markdown';
    main.innerHTML = icon('Download') + '<span class="bolt-button-text body-m pr-fx-label">' +
      busyLabel + '</span>';

    var divider = document.createElement('div');
    divider.className = 'bolt-split-button-divider flex-noshrink';

    var toggleWrap = document.createElement('div');
    toggleWrap.className = 'inline-flex-row';
    var toggle = document.createElement('button');
    toggle.type = 'button';
    toggle.setAttribute('role', 'button');
    toggle.setAttribute('aria-haspopup', 'true');
    toggle.setAttribute('aria-expanded', 'false');
    toggle.setAttribute('aria-label', 'Export options');
    toggle.className = 'bolt-split-button-option flex-self-stretch body-s bolt-button ' +
      'bolt-icon-button enabled icon-only bolt-focus-treatment pr-fx-toggle';
    toggle.innerHTML = icon('ChevronDownMed', 'small');
    toggleWrap.appendChild(toggle);

    var menu = document.createElement('div');
    menu.id = 'pr-feedback-menu';
    menu.setAttribute('role', 'menu');
    menu.hidden = true;

    container.appendChild(main);
    container.appendChild(divider);
    container.appendChild(toggleWrap);
    container.appendChild(menu);
    return { container: container, main: main, toggle: toggle, menu: menu };
  }

  var adapter = {
    name: 'azure-devops',
    matches: matches,
    isPrPage: isPrPage,
    prView: prView,
    prId: prId,
    prLabel: function (id) { return 'PR !' + id; },
    threadsIn: threadsIn,
    markdownRule: markdownRule,
    missingCount: missingCount,
    collect: collect,
    findTab: findTab,
    tabReady: tabReady,
    expandAll: expandAllDiscussions,
    singleFilePath: singleFilePath,
    text: {
      missingNote: function (missing, overviewRead) {
        return '⚠️ ' + missing + ' more comment thread' +
          (missing === 1 ? ' is' : 's are') + ' listed in the file tree but could not be ' +
          'read (usually because ' + (missing === 1 ? 'it sits' : 'they sit') +
          ' on lines hidden between diff hunks)' + (overviewRead
            ? '. Set the Overview feed filter to "Show everything" and export again.'
            : '. Export from the **Overview** tab to include every thread.');
      },
      generalSkipped: 'ℹ️ PR-level (general) comments are only listed on the **Overview** tab, ' +
        'which could not be opened from here. Export from the Overview tab to include them.',
      noThreads: function (view, overviewRead) {
        return view === 'overview' || overviewRead
          ? ' in the activity feed. If you expected some, set the feed filter to "Show everything" and try again.'
          : ' in the Files diff. The **Overview** tab lists every thread — export from there.';
      },
      missingButtonNote: function (missing, overviewRead) {
        return missing + ' more thread(s) listed in the file tree were not found — ' +
          (overviewRead ? 'set the Overview feed filter to "Show everything"'
                        : 'export from the Overview tab to include every thread');
      },
      menuUnresolved: 'Active / Pending threads',
      menuAll: 'Incl. Resolved, Closed, Fixed, Won’t Fix',
      disabledTitle: 'Open the Overview or Files tab to export'
    },
    button: {
      create: createButton,
      mountPoint: mountPoint
    }
  };

  PRFX.platforms.push(adapter);
  PRFX.azureDevOps = adapter;
})(typeof globalThis !== 'undefined' ? globalThis : this);
