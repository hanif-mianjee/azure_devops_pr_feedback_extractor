/*
 * PR Feedback to Markdown — GitHub adapter (github.com and *.ghe.com)
 * --------------------------------------------------------------------
 * Everything that knows GitHub markup and flow. Shared pieces (Markdown,
 * collector, sweep, delivery) live in core.js; the button wiring and SPA
 * observer live in content.js. Markup verified on live pages, Dec 2026.
 *
 * Works on two tabs:
 *   - Conversation (recommended): the timeline lists EVERY review thread —
 *     including resolved and outdated ones — with its file, a code preview
 *     and all replies, plus PR-level comments and review summaries. Collapsed
 *     threads (GitHub collapses resolved/outdated ones and loads their body on
 *     demand) and "Load more…" timeline pages are opened as the page is swept.
 *   - Files changed: the diff only shows threads on lines still in the diff,
 *     so the export temporarily opens GitHub's Comments side panel (which
 *     lists every thread, review summary and PR-level comment), reads it,
 *     restores it, then sweeps the diff — whose inline threads give the
 *     *current* line numbers. If the panel can't be opened, it reads the
 *     Conversation tab instead and comes back.
 * Thread identity across the three renderings: the thread id (Conversation
 * turbo-frame = Files changed data-marker-id) and the first comment's id
 * (discussion_r<id> / r<id> / paneldiscussion_r<id>).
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

  var THREAD_SEL = '.js-resolvable-timeline-thread-container';      // Conversation (Rails)
  var PANEL_TOGGLE_SEL = 'button[data-telemetry-action="pull_requests.comments.toggle_panel"]';

  function each(list, fn) { Array.prototype.forEach.call(list, fn); }

  // Visible text without the LRM/RLM marks GitHub wraps file paths in.
  function ghText(el) {
    return el ? el.textContent.replace(/[‎‏]/g, '').replace(/\s+/g, ' ').trim() : '';
  }

  // A user's login from their profile link ("/octocat", "https://host/octocat",
  // "/apps/some-bot"); falls back to the link text, e.g. "Full Name (login)".
  // Logins are used everywhere because the views disagree on display names.
  function login(a) {
    if (!a) return 'Unknown';
    var href = a.getAttribute('href') || '';
    var m = href.match(/^(?:https?:\/\/[^\/]+)?\/(?:apps\/)?([^\/?#]+)\/?$/);
    if (m) {
      try { return decodeURIComponent(m[1]); } catch (e) { return m[1]; }
    }
    var t = ghText(a);
    var mm = t.match(/\(([^()]+)\)\s*$/);
    return mm ? mm[1] : (t.replace(/^@/, '') || 'Unknown');
  }

  // "2026-01-02T03:04:05Z" whichever way the view wrote it (Rails omits the
  // milliseconds, React adds ".000Z"), so the collector's signature keys match.
  function isoDate(dt) {
    if (!dt) return '';
    var d = new Date(dt);
    return isNaN(d.getTime()) ? dt : d.toISOString().replace(/\.\d+Z$/, 'Z');
  }

  // ---- diff rows -----------------------------------------------------------

  function intOrNull(v) {
    v = (v || '').trim();
    return /^\d+$/.test(v) ? parseInt(v, 10) : null;
  }

  // Conversation / classic diff row: td.blob-num ×2 (old, new) + td.blob-code.
  function readRailsRow(tr) {
    var nums = tr.querySelectorAll('td.blob-num');
    var code = tr.querySelector('td.blob-code');
    if (!nums.length || !code) return null;
    var marker = /blob-code-addition/.test(code.className) ? '+'
      : /blob-code-deletion/.test(code.className) ? '-' : ' ';
    var oldNum = null, newNum = null;
    if (nums.length >= 2) {
      oldNum = intOrNull(nums[0].getAttribute('data-line-number'));
      newNum = intOrNull(nums[1].getAttribute('data-line-number'));
    } else {
      var only = intOrNull(nums[0].getAttribute('data-line-number'));
      if (marker === '-') oldNum = only; else newNum = only;
    }
    var inner = code.querySelector('.blob-code-inner') || code;
    var text = inner.textContent.replace(/\s+$/, '');
    return { marker: marker, num: null, oldNum: oldNum, newNum: newNum, text: text };
  }

  // Cells of a React diff row that belong to the row itself (an inline thread
  // renders *inside* its anchored row's text cell — never read from it).
  function ownCells(tr, re) {
    return Array.prototype.filter.call(tr.children, function (td) {
      return re.test(td.className || '');
    });
  }

  // Files changed / side-panel preview row (React; CSS-module class names
  // carry a hash suffix, so match on the stable prefix): line-number cells
  // (old, new), an optional "+"/"-" marker and the code text.
  function readReactRow(tr, side) {
    var numCells = ownCells(tr, /diffLineNumber/i);
    var textCells = ownCells(tr, /diffTextCell/i);
    if (!numCells.length) return null;
    function num(td) {
      return td ? intOrNull(td.getAttribute('data-line-number') || td.textContent) : null;
    }
    var oldNum = num(numCells[0]);
    var newNum = numCells.length > 1 ? num(numCells[numCells.length - 1]) : null;
    if (oldNum == null && newNum == null) return null;      // hunk header etc.
    var cell = textCells.length ? textCells[side === 'L' ? 0 : textCells.length - 1] : null;
    var inner = cell ? (cell.querySelector('[class*="diffTextInner"]') || cell) : null;
    var markEl = cell ? cell.querySelector('[class*="diffTextMarker"]') : null;
    var marker = markEl ? markEl.textContent.trim() : '';
    if (marker !== '+' && marker !== '-') {
      // Unified diffs leave the old number empty on added rows and the new
      // one empty on removed rows.
      marker = numCells.length > 1 && oldNum == null ? '+'
        : numCells.length > 1 && newNum == null ? '-' : ' ';
    }
    var text = inner ? inner.textContent.replace(/\s+$/, '') : '';
    return { marker: marker, num: null, oldNum: oldNum, newNum: newNum, text: text };
  }

  // ---- markdown: GitHub-specific widgets in comment bodies ------------------

  function suggestionBlock(lines) {
    return lines.length
      ? '\n**Suggested change**\n```\n' + core.diffLinesToBlock(lines.map(function (l) {
        l.num = l.marker === '-' ? l.oldNum : (l.newNum != null ? l.newNum : l.oldNum);
        return l;
      })) + '\n```\n'
      : '';
  }

  function markdownRule(el, tag) {
    var cls = typeof el.className === 'string' ? el.className : '';
    // Copy-to-clipboard buttons GitHub adds to code blocks.
    if (tag === 'clipboard-copy' || /\bzeroclipboard-container\b/.test(cls)) return '';
    // Task lists.
    if (tag === 'input' && (el.getAttribute('type') || '').toLowerCase() === 'checkbox') {
      var next = el.nextSibling;
      var gap = next && next.nodeType === 3 && /^\s/.test(next.nodeValue) ? '' : ' ';
      return (el.checked || el.hasAttribute('checked') ? '[x]' : '[ ]') + gap;
    }
    if (tag !== 'div' && tag !== 'table') return null;
    // Suggested changes render as a small diff table (Rails: blob-code cells;
    // React: diffTextInner cells) inside a "Suggested change" box.
    var isBox = tag === 'div' && /suggest/i.test(cls);
    if (isBox || tag === 'table') {
      var rails = el.querySelectorAll('td.blob-code-addition, td.blob-code-deletion').length;
      var react = !rails && isBox && el.querySelector('[class*="diffTextInner"]');
      if (rails) {
        var lines = [];
        each(el.querySelectorAll('tr'), function (tr) {
          var ln = readRailsRow(tr);
          if (ln) lines.push(ln);
        });
        if (lines.length) return suggestionBlock(lines);
      } else if (react) {
        var rl = [];
        each(el.querySelectorAll('tr'), function (tr) {
          var ln = readReactRow(tr);
          if (ln) rl.push(ln);
        });
        if (rl.length) return suggestionBlock(rl);
      }
    }
    // Highlighted code block: <div class="highlight highlight-source-python"><pre>…
    var m = tag === 'div' && cls.match(/\bhighlight-source-([\w+#.-]+)/);
    if (m) {
      var pre = el.querySelector('pre');
      if (pre) return '\n```' + m[1] + '\n' + pre.textContent.replace(/\n+$/, '') + '\n```\n';
    }
    return null;
  }

  // ---- comments --------------------------------------------------------------

  // A minimized ("hidden as off-topic/outdated/…") comment: left out.
  function isMinimized(el) {
    return el.classList.contains('minimized-comment') ||
      !!el.querySelector(':scope > .minimized-comment:not(.d-none)');
  }

  function readComment(el, isReply, bodyEl) {
    var a = el.querySelector('[data-testid="avatar-link"], a.author') ||
      el.querySelector('a[aria-label$="\'s profile"]');
    var t = el.querySelector('relative-time[datetime], time[datetime]');
    var body = bodyEl || el.querySelector('.js-comment-body, .comment-body, .markdown-body');
    return {
      author: login(a),
      dateISO: isoDate(t ? t.getAttribute('datetime') : ''),
      isReply: !!isReply,
      bodyMd: body ? core.htmlToMarkdown(body) : ''
    };
  }

  // Comments of a React review thread (Files changed inline or side panel):
  // one element per comment, id "r<id>" / "paneldiscussion_r<id>".
  function reactComments(scope) {
    var els = [];
    each(scope.querySelectorAll('[data-testid="review-thread"] [id]'), function (el) {
      var m = el.id.match(/^(?:panel)?(?:discussion_)?r(\d+)$/);
      if (m && !isMinimized(el)) els.push({ el: el, id: m[1] });
    });
    return {
      firstId: els.length ? els[0].id : '',
      comments: els.map(function (x, i) { return readComment(x.el, i > 0); })
    };
  }

  // Label texts of a thread that aren't inside its comments ("Resolved",
  // "Outdated"; comment badges like "Author" are excluded).
  function threadLabels(el, commentSel) {
    var out = [];
    each(el.querySelectorAll('.Label, [data-component="Label"], [class*="Label-Label"]'), function (l) {
      if (!l.closest(commentSel)) out.push(ghText(l).toLowerCase());
    });
    return out;
  }

  function statusOf(resolved, labels) {
    var r = resolved || labels.indexOf('resolved') >= 0;
    return (r ? 'Resolved' : 'Active') + (labels.indexOf('outdated') >= 0 ? ' (outdated)' : '');
  }

  // ---- Conversation tab (Rails) ------------------------------------------------

  function railsThreadId(el) {
    var frame = el.closest('turbo-frame[id^="review-thread-or-comment-id-"]');
    if (frame) return frame.id.replace(/^\D+/, '');
    var m = (el.getAttribute('data-deferred-content-url') || '').match(/\/threads\/(\d+)/);
    return m ? m[1] : '';
  }

  function railsFilePath(el) {
    var link = el.querySelector('a.text-mono');
    var p = ghText(link);
    if (p) return p;
    // Classic Files changed: the thread sits inside the file's container.
    var f = el.closest('[data-tagsearch-path]');
    if (f) return f.getAttribute('data-tagsearch-path');
    var file = el.closest('.file');
    var hdr = file && file.querySelector('.file-header[data-path]');
    return hdr ? hdr.getAttribute('data-path') : '';
  }

  // The commented lines: the preview's last row (GitHub shows a few lines of
  // context *ending* at the commented line), or the range a multi-line
  // comment states ("Comment on lines +12 to +15").
  function railsHighlight(el) {
    var rows = Array.prototype.filter.call(el.querySelectorAll('table.diff-table tr'), function (tr) {
      return tr.querySelector('td.blob-num') && !tr.closest('.review-comment, .comment-body');
    });
    if (!rows.length) {
      // Classic Files changed: the thread row follows its anchored line.
      var holder = el.closest('tr');
      var prev = holder && holder.previousElementSibling;
      if (prev && prev.querySelector('td.blob-num')) rows = [prev];
    }
    var lines = rows.map(readRailsRow).filter(Boolean);
    if (!lines.length) return null;
    var s = el.querySelector('.js-multi-line-preview-start');
    var e = el.querySelector('.js-multi-line-preview-end');
    var sm = s && ghText(s).match(/([+-]?)(\d+)/);
    var em = e && ghText(e).match(/([+-]?)(\d+)/);
    if (sm && em) {
      var lo = parseInt(sm[2], 10), hi = parseInt(em[2], 10);
      var picked = lines.filter(function (ln) {
        var v = em[1] === '-' ? ln.oldNum : (ln.newNum != null ? ln.newNum : ln.oldNum);
        return v != null && v >= lo && v <= hi;
      });
      if (picked.length) return core.highlightFromLines(picked);
    }
    return core.highlightFromLines([lines[lines.length - 1]]);
  }

  function railsThread(el) {
    var comments = [];
    var firstId = '';
    each(el.querySelectorAll('.review-comment'), function (c) {
      if (c.closest(THREAD_SEL) !== el || isMinimized(c)) return;
      if (!firstId) firstId = (c.id.match(/(\d+)$/) || [])[1] || '';
      comments.push(readComment(c, comments.length > 0));
    });
    if (!comments.length) return null;    // collapsed: body not loaded yet
    return {
      threadId: railsThreadId(el),
      commentId: firstId ? 'r' + firstId : '',
      status: statusOf(el.getAttribute('data-resolved') === 'true', threadLabels(el, '.review-comment')),
      filePath: railsFilePath(el),
      highlight: railsHighlight(el),
      comments: comments
    };
  }

  // PR-level comment (#issuecomment-<id>) — the PR description is not one.
  function railsIssueComment(el, id) {
    if (isMinimized(el)) return null;
    var body = el.querySelector('.js-comment-body, .comment-body');
    if (!body) return null;
    return general('ic' + id, [readComment(el, false, body)]);
  }

  // A review's summary text ("Request changes: please …"), when it has one.
  function railsReviewSummary(el, id) {
    var body = Array.prototype.filter.call(el.querySelectorAll('.js-comment-body, .comment-body'),
      function (b) { return !b.closest(THREAD_SEL); })[0];
    if (!body || !ghText(body)) return null;
    return general('rv' + id, [readComment(el, false, body)]);
  }

  function general(commentId, comments) {
    return { threadId: '', commentId: commentId, status: 'Active', filePath: '',
      highlight: null, comments: comments };
  }

  // ---- Files changed (React) ------------------------------------------------------

  function inlineFilePath(marker) {
    var entry = marker.closest('[class*="diffEntry"]');
    var name = entry && (entry.querySelector('[class*="file-name"] code') ||
      entry.querySelector('h3 code') || entry.querySelector('[class*="file-name"]'));
    if (ghText(name)) return ghText(name);
    var fp = entry && entry.querySelector('[data-file-path]');
    if (fp) return fp.getAttribute('data-file-path');
    // The grid cell id starts with the file's diff anchor: match its header link.
    var td = marker.closest('td');
    var gid = td && (td.getAttribute('data-grid-cell-id') || '').match(/^(diff-[0-9a-f]+)/);
    var a = gid && document.querySelector('a[href="#' + gid[1] + '"]');
    return ghText(a);
  }

  // The anchored rows: the thread renders inside its last line's row; the
  // heading says "Comment on line R526" or "Comment on lines R520 to R526"
  // (L = original file, R = PR version).
  function inlineHighlight(marker) {
    var tr = marker.closest('tr');
    if (!tr) return null;
    var heading = marker.querySelector('[class*="inlineReviewThreadHeading"]') || marker.querySelector('h2');
    var toks = [];
    ghText(heading).replace(/\b([LR])(\d+)\b/g, function (x, side, n) {
      toks.push({ side: side, n: parseInt(n, 10) });
      return x;
    });
    var lines = [];
    if (toks.length) {
      var start = toks[0];
      var endSide = toks[toks.length - 1].side;
      var row = tr;
      for (var guard = 0; row && guard < 500; guard++) {
        var ln = readReactRow(row, endSide);
        if (ln) {
          var vs = start.side === 'L' ? ln.oldNum : ln.newNum;
          if (vs != null && vs < start.n) break;
          lines.unshift(ln);
          if (vs === start.n) break;
        }
        row = row.previousElementSibling;
      }
    } else {
      var only = readReactRow(tr);
      if (only) lines.push(only);
    }
    var h = core.highlightFromLines(lines);
    if (h) h.current = true;      // read from the live diff
    return h;
  }

  function inlineThread(marker) {
    var rc = reactComments(marker);
    if (!rc.comments.length) return null;
    var resolvable = marker.querySelector('[class*="ResolvableContainer"]');
    return {
      threadId: marker.getAttribute('data-marker-id') || '',
      commentId: rc.firstId ? 'r' + rc.firstId : '',
      status: statusOf(/\bresolved\b/i.test(ghText(resolvable)),
        threadLabels(marker, '[data-testid="review-thread"]')),
      filePath: inlineFilePath(marker),
      highlight: inlineHighlight(marker),
      comments: rc.comments
    };
  }

  // ---- Comments side panel (React) ----------------------------------------------

  function panelThread(article) {
    var rc = reactComments(article);
    if (!rc.comments.length) return null;
    var lines = [];
    each(article.querySelectorAll('[class*="StaticDiffPreview"] tr'), function (tr) {
      var ln = readReactRow(tr);
      if (ln) lines.push(ln);
    });
    var highlight = core.highlightFromLines(lines);
    if (!highlight) {
      // No preview: the header still says "Line 584" / "Lines 580–584".
      var lineEl = Array.prototype.filter.call(article.querySelectorAll('span'), function (s) {
        return /^Lines?\s+\d+/i.test(ghText(s)) && !s.closest('[data-testid="review-thread"]');
      })[0];
      var m = lineEl && ghText(lineEl).match(/(\d+)(?:\D+(\d+))?/);
      if (m) highlight = { startLine: +m[1], endLine: +(m[2] || m[1]), lines: [] };
    }
    return {
      threadId: '',
      commentId: rc.firstId ? 'r' + rc.firstId : '',
      status: statusOf(false, threadLabels(article, '[data-testid="review-thread"]')),
      filePath: ghText(article.querySelector('a[class*="file-name"]')),
      highlight: highlight,
      comments: rc.comments
    };
  }

  function panelGeneral(article, commentId, nested) {
    var body = Array.prototype.filter.call(article.querySelectorAll('.markdown-body'), function (b) {
      return b.closest('article') === article;
    })[0];
    if (!body || (nested && !ghText(body))) return null;
    var header = article.querySelector('[data-testid="comment-header"]') || article;
    var c = readComment(header, false, body);
    return general(commentId, [c]);
  }

  // ---- every thread under `root` ------------------------------------------------

  function threadsIn(root) {
    var out = [];
    function add(t) { if (t && t.comments.length) out.push(t); }
    each(root.querySelectorAll(THREAD_SEL), function (el) { add(railsThread(el)); });
    each(root.querySelectorAll('[data-marker-id]'), function (el) {
      if (el.querySelector('[data-testid="review-thread"]')) add(inlineThread(el));
    });
    each(root.querySelectorAll('article'), function (a) {
      var m;
      if ((m = (a.id || '').match(/^panelissuecomment-(\d+)$/))) add(panelGeneral(a, 'ic' + m[1], false));
      else if ((m = (a.id || '').match(/^panelpullrequestreview-(\d+)$/))) add(panelGeneral(a, 'rv' + m[1], true));
      else if (!a.querySelector('article') && a.querySelector('[data-testid="review-thread"]')) add(panelThread(a));
    });
    each(root.querySelectorAll('[id^="issuecomment-"]'), function (el) {
      var m = el.id.match(/^issuecomment-(\d+)$/);
      if (m && !el.closest('article')) add(railsIssueComment(el, m[1]));
    });
    each(root.querySelectorAll('[id^="pullrequestreview-"]'), function (el) {
      var m = el.id.match(/^pullrequestreview-(\d+)$/);
      if (m && !el.closest('article')) add(railsReviewSummary(el, m[1]));
    });
    return out;
  }

  // ---- Conversation tab: expand + sweep ---------------------------------------------

  // Open what hides feedback, repeating until nothing is left:
  //   - collapsed review threads (GitHub collapses resolved and outdated ones
  //     and fetches their body when opened) — resolved ones only for "Export
  //     all" (a thread's state is known before it's opened);
  //   - "Load more…" buttons of a long timeline (a form the page submits
  //     with fetch; submitInApp cancels it if it would navigate instead).
  function expandConversation(state) {
    function candidates() {
      var out = [];
      each(document.querySelectorAll(THREAD_SEL), function (t) {
        if (!state.includeResolved && t.getAttribute('data-resolved') === 'true') return;
        var b = t.querySelector('button.review-thread-chevron[aria-expanded="false"], ' +
          'button[data-action*="review-thread-collapsible#toggle"][aria-expanded="false"]');
        if (b && b.closest(THREAD_SEL) === t) out.push({ el: b, more: false });
      });
      if (!state.noLoadMore) {
        each(document.querySelectorAll('form.js-ajax-pagination button[type="submit"], ' +
          'form.ajax-pagination-form button[type="submit"]'), function (b) {
          if (!b.disabled) out.push({ el: b, more: true });
        });
      }
      return out.filter(function (c) {
        return !state.tries || (state.tries.get(c.el) || 0) < L.EXPAND_MAX_TRIES;
      });
    }
    function round(n) {
      var cands = candidates();
      if (!cands.length || n >= L.EXPAND_MAX_ROUNDS) return Promise.resolve(state);
      cands.forEach(function (c) {
        if (!c.el.isConnected) return;
        var tries = state.tries ? (state.tries.get(c.el) || 0) : 0;
        if (state.tries) state.tries.set(c.el, tries + 1);
        if (c.more) {
          if (!core.submitInApp(c.el)) {
            console.warn('[PR feedback] "Load more" would reload the page — skipped.');
            state.noLoadMore = true;
          }
          return;
        }
        try { c.el.click(); } catch (e) { return; }
        if (!tries) state.threads++;
      });
      return settle(document.body, 300, 3000).then(function () { return round(n + 1); });
    }
    return round(0);
  }

  // An opened thread whose body is still being fetched.
  function loadingThreads() {
    return Array.prototype.some.call(document.querySelectorAll(THREAD_SEL), function (t) {
      return !!t.querySelector('button[aria-expanded="true"]') &&
        !t.querySelector('.review-comment') && !!t.querySelector('include-fragment');
    });
  }

  // A React comment box on screen that hasn't rendered its text yet.
  function emptyReactComments() {
    return Array.prototype.some.call(document.querySelectorAll('[data-testid="review-thread"]'),
      function (t) { return !t.querySelector('.markdown-body') && core.inViewport(t); });
  }

  function sweepConversation(col, state, report) {
    function findScroller() {
      return scrollParent(document.querySelector('.js-discussion') ||
        document.querySelector(THREAD_SEL) || document.body);
    }
    function visit() {
      return expandConversation(state).then(function () {
        return waitFor(function () { return !loadingThreads(); }, L.COMMENT_WAIT_MS * 2);
      }).then(function () {
        collectThreads(document, col, false);
      });
    }
    return sweep(findScroller, visit, function (f) { report('Conversation', f); }).then(function () {
      console.log('%c[PR feedback] Conversation tab: ' + state.threads +
        ' collapsed thread(s) opened, ' + col.order.length + ' thread(s) collected.', 'color:#9c27b0');
    });
  }

  // ---- Files changed: Comments side panel ---------------------------------------------

  function commentsPanel() {
    var p = document.getElementById('docked-side-panel-content');
    return p && p.querySelector('button[data-telemetry-action^="pull_requests.comments.view_"], ' +
      'ul[aria-label="Comments view mode"]') ? p : null;
  }

  // Open the Comments panel unless it's open. Resolves { ok, opened }.
  function openPanel(timeoutMs) {
    if (commentsPanel()) return Promise.resolve({ ok: true, opened: false });
    var toggle = document.querySelector(PANEL_TOGGLE_SEL);
    if (!toggle) return Promise.resolve({ ok: false, opened: false });
    toggle.click();
    return waitFor(function () { return !!commentsPanel(); }, timeoutMs).then(function (ok) {
      if (!ok) {
        if (toggle.isConnected && toggle.getAttribute('aria-expanded') === 'true') toggle.click();
        return { ok: false, opened: false };
      }
      return settle(document.body, 500, 5000).then(function () { return { ok: true, opened: true }; });
    });
  }

  function closePanel() {
    var toggle = document.querySelector(PANEL_TOGGLE_SEL);
    if (toggle && toggle.getAttribute('aria-expanded') === 'true') toggle.click();
    else if (commentsPanel()) {
      var close = commentsPanel().querySelector('button[aria-label="Close side panel"]') ||
        Array.prototype.filter.call(commentsPanel().querySelectorAll('button'), function (b) {
          return /^close side panel$/i.test(ghText(b));
        })[0];
      if (close) close.click();
    }
  }

  // Read every thread from the Comments panel: switch it to "All" (restored
  // afterwards), sweep its list, close it again if the export opened it.
  // Resolves true when the panel was read.
  function readPanel(col, state, report) {
    report('Comments panel', null);
    return openPanel(state.timeoutMs).then(function (res) {
      if (!res.ok) {
        console.warn('[PR feedback] Comments panel not available.');
        return false;
      }
      var panel = commentsPanel();
      var modes = panel.querySelectorAll('button[data-telemetry-action^="pull_requests.comments.view_"]');
      var prev = Array.prototype.filter.call(modes, function (b) {
        return b.getAttribute('aria-pressed') === 'true';
      })[0];
      var all = panel.querySelector('button[data-telemetry-action="pull_requests.comments.view_all"]');
      var switched = false;
      var ready = Promise.resolve();
      if (all && all !== prev) {
        all.click();
        switched = true;
        ready = settle(document.body, 400, 4000);
      }
      function findScroller() {
        var p = commentsPanel();
        var sc = p && (p.querySelector('.overflow-auto') ||
          scrollParent(p.querySelector('article')));
        return sc && sc.scrollHeight > sc.clientHeight + 1 ? sc : null;
      }
      function visit() {
        return waitFor(function () { return !emptyReactComments(); }, L.COMMENT_WAIT_MS)
          .then(function () {
            var p = commentsPanel();
            if (p) collectThreads(p, col, false);
          });
      }
      return ready.then(function () {
        return sweep(findScroller, visit, function (f) { report('Comments panel', f); });
      }).then(function () {
        if (switched && prev && prev.isConnected) prev.click();
        if (res.opened) closePanel();
        return settle(document.body, 300, 3000);
      }).then(function () {
        console.log('%c[PR feedback] Comments panel: ' + col.order.length +
          ' thread(s) collected.', 'color:#9c27b0');
        return true;
      });
    });
  }

  // Sweep the diff (nothing is expanded — the panel already listed every
  // thread; inline threads add the current line numbers).
  function sweepDiff(col, state, report) {
    function findScroller() {
      return scrollParent(document.querySelector('[data-testid="progressive-diffs-list"], ' +
        '[class*="diffEntry"], #files'));
    }
    function visit() {
      return waitFor(function () { return !emptyReactComments(); }, L.COMMENT_WAIT_MS)
        .then(function () { collectThreads(document, col, true); });
    }
    return sweep(findScroller, visit, function (f) { report('files', f); });
  }

  // ---- switching PR tabs -----------------------------------------------------------

  var PR_PATH_RE = /^(\/[^\/]+\/[^\/]+\/pull\/\d+)(?:\/([^\/?#]+))?/i;

  // Base path of a PR URL ("/o/r/pull/13/changes" → "/o/r/pull/13").
  function prBase(pathname) {
    var m = (pathname || '').match(PR_PATH_RE);
    return m ? m[1].toLowerCase() : '';
  }

  // Which tab of *this* PR a link points to: 'overview' (Conversation),
  // 'files' (Files changed, all commits) or null.
  function tabOfHref(href) {
    var u = core.samePrUrl(href, prBase);
    if (!u) return null;
    var rest = u.pathname.replace(/\/+$/, '').slice(prBase(u.pathname).length).toLowerCase();
    if (rest === '') return 'overview';
    if (rest === '/files' || rest === '/changes') return 'files';
    return null;
  }

  function findTab(name) {
    var cands = document.querySelectorAll('nav[aria-label="Pull request navigation"] a[href], ' +
      '.tabnav-tabs a[href], a.tabnav-tab[href]');
    for (var i = 0; i < cands.length; i++) {
      if (tabOfHref(cands[i].getAttribute('href')) === name) return cands[i];
    }
    return null;
  }

  function tabReady(name) {
    return name === 'overview'
      ? !!document.querySelector('.js-discussion, [data-partial-name^="pullRequestsConversations"], ' + THREAD_SEL)
      : !!document.querySelector('[data-testid="progressive-diffs-list"], [class*="diffEntry"], #files');
  }

  // ---- export flow -----------------------------------------------------------------

  // Async: gather every thread and build the Markdown.
  //   - Conversation: sweep the timeline, opening collapsed threads and
  //     "Load more…" pages as it goes.
  //   - Files changed: 1) read the Comments panel (or, without one, the
  //     Conversation tab and come back), 2) sweep the diff for current line
  //     numbers. Every step falls back gracefully.
  // Resolves to { markdown, count, missing, overviewRead }.
  // opts: { expand: false } scrapes only what is rendered right now;
  //       { onProgress(fraction|null, stage) } reports progress.
  function collect(includeResolved, opts) {
    opts = opts || {};
    var startView = opts.view || prView() || 'files';
    var col = core.newCollector();
    var state = core.newExpandState();
    state.timeoutMs = opts.tabTimeoutMs || L.TAB_TIMEOUT_MS;
    state.includeResolved = !!includeResolved;
    var listRead = false;
    function report(stage, f) { if (opts.onProgress) opts.onProgress(f, stage); }
    var work;
    if (opts.expand === false) {
      collectThreads(document, col, startView === 'files');
      work = Promise.resolve();
    } else if (startView === 'files') {
      work = readPanel(col, state, report).then(function (ok) {
        if (ok) { listRead = true; return null; }
        report('Conversation', null);
        return core.goToTab(adapter, 'overview', opts.tabTimeoutMs).then(function (onConv) {
          if (!onConv) {
            console.warn('[PR feedback] Could not open the Conversation tab — reading the diff only.');
            return null;
          }
          return sweepConversation(col, state, report).then(function () {
            listRead = true;
            report('files', null);
            return core.goToTab(adapter, 'files', opts.tabTimeoutMs);
          });
        });
      }).then(function () {
        return prView() === 'files' ? sweepDiff(col, state, report) : null;
      });
    } else {
      work = sweepConversation(col, state, report);
    }
    return work.then(function () {
      var view = prView() || startView;
      var threads = core.collectedThreads(col, includeResolved);
      return {
        markdown: core.renderMarkdown(threads, {
          includeResolved: includeResolved, view: view, missing: 0,
          overviewRead: listRead,
          generalSkipped: startView === 'files' && !listRead && opts.expand !== false
        }),
        count: threads.length,
        missing: 0,
        overviewRead: listRead
      };
    });
  }

  function expandAll() {
    var state = core.newExpandState();
    state.includeResolved = true;
    return expandConversation(state).then(function (s) { return s.threads; });
  }

  // ---- page detection ------------------------------------------------------------

  // github.com and GitHub Enterprise Cloud with data residency (<tenant>.ghe.com).
  function matches() {
    if (typeof location === 'undefined') return false;
    var h = (location.hostname || '').toLowerCase();
    return h === 'github.com' || /\.ghe\.com$/.test(h);
  }

  function prMatch() {
    return typeof location !== 'undefined' ? (location.pathname || '').match(PR_PATH_RE) : null;
  }

  function isPrPage() { return !!prMatch(); }

  // 'overview' = Conversation (/pull/N), 'files' = Files changed
  // (/pull/N/files or /pull/N/changes, incl. a commit range), null for tabs
  // without review threads (Commits, Checks, …) where the button is disabled.
  function prView() {
    var m = prMatch();
    if (!m) return null;
    var sub = (m[2] || '').toLowerCase();
    if (sub === '') return 'overview';
    if (sub === 'files' || sub === 'changes') return 'files';
    return null;
  }

  function prId() {
    var m = prMatch();
    return m ? m[1].match(/(\d+)$/)[1] : null;
  }

  // ---- button (Primer-style split button in the PR header) -----------------------

  var SVG_DOWNLOAD = '<svg aria-hidden="true" viewBox="0 0 16 16" width="16" height="16">' +
    '<path d="M2.75 14A1.75 1.75 0 0 1 1 12.25v-2.5a.75.75 0 0 1 1.5 0v2.5c0 .138.112.25.25.25h10.5a.25.25 0 0 0 .25-.25v-2.5a.75.75 0 0 1 1.5 0v2.5A1.75 1.75 0 0 1 13.25 14Z"></path>' +
    '<path d="M7.25 7.689V2a.75.75 0 0 1 1.5 0v5.689l1.97-1.969a.749.749 0 1 1 1.06 1.06l-3.25 3.25a.749.749 0 0 1-1.06 0L4.22 6.78a.749.749 0 1 1 1.06-1.06l1.97 1.969Z"></path></svg>';
  var SVG_CHEVRON = '<svg aria-hidden="true" viewBox="0 0 16 16" width="16" height="16">' +
    '<path d="m4.427 7.427 3.396 3.396a.25.25 0 0 0 .354 0l3.396-3.396A.25.25 0 0 0 11.396 7H4.604a.25.25 0 0 0-.177.427Z"></path></svg>';

  // GitHub's own CSS variables follow its light/dark/high-contrast themes.
  function injectStyles() {
    if (document.getElementById('pr-feedback-styles-gh')) return;
    var css = [
      '#pr-feedback-export.pr-fx-gh { position: relative; display: inline-flex; align-items: stretch; flex-shrink: 0; }',
      '.pr-fx-gh .pr-fx-btn {',
      '  display: inline-flex; align-items: center; gap: 6px; height: 32px; margin: 0; padding: 0 12px;',
      '  font: 500 14px/20px -apple-system, BlinkMacSystemFont, "Segoe UI", "Noto Sans", Helvetica, Arial, sans-serif;',
      '  color: var(--button-default-fgColor-rest, var(--fgColor-default, #1f2328));',
      '  background: var(--button-default-bgColor-rest, #f6f8fa);',
      '  border: 1px solid var(--button-default-borderColor-rest, var(--borderColor-default, #d1d9e0));',
      '  cursor: pointer; white-space: nowrap; box-sizing: border-box;',
      '}',
      '.pr-fx-gh .pr-fx-btn:hover:not(:disabled) { background: var(--button-default-bgColor-hover, #eff2f5); }',
      '.pr-fx-gh .pr-fx-btn:disabled { cursor: not-allowed; opacity: .55; }',
      '.pr-fx-gh .pr-fx-btn:focus-visible { outline: 2px solid var(--focus-outlineColor, #0969da); outline-offset: -2px; }',
      '.pr-fx-gh .pr-fx-btn svg { fill: currentColor; color: var(--fgColor-muted, #59636e); flex-shrink: 0; }',
      '.pr-fx-gh .pr-fx-main { border-radius: 6px 0 0 6px; }',
      '.pr-fx-gh .pr-fx-toggle { border-radius: 0 6px 6px 0; border-left-width: 0; padding: 0 8px; }',
      '.pr-fx-gh #pr-feedback-menu {',
      '  position: absolute; top: calc(100% + 4px); right: 0; min-width: 260px; z-index: 100; padding: 8px 0;',
      '  background: var(--overlay-bgColor, var(--bgColor-default, #fff)); color: var(--fgColor-default, #1f2328);',
      '  border: 1px solid var(--borderColor-default, #d1d9e0); border-radius: 12px;',
      '  box-shadow: var(--shadow-floating-small, 0 1px 3px rgba(31,35,40,.12), 0 8px 24px rgba(66,74,83,.12));',
      '}',
      '.pr-fx-gh #pr-feedback-menu[hidden] { display: none; }',
      '.pr-fx-gh .pr-fx-menu-item {',
      '  display: block; width: 100%; text-align: left; padding: 6px 16px; background: none; border: 0;',
      '  cursor: pointer; color: inherit; font: inherit; font-size: 14px; white-space: nowrap; box-sizing: border-box;',
      '}',
      '.pr-fx-gh .pr-fx-menu-item:hover { background: var(--control-transparent-bgColor-hover, rgba(208,215,222,.32)); }',
      '.pr-fx-gh .pr-fx-menu-sub { display: block; font-size: 12px; margin-top: 2px; color: var(--fgColor-muted, #59636e); }',
      '#pr-feedback-export.pr-fx-floating { position: fixed; right: 24px; bottom: 24px; z-index: 99;',
      '  border-radius: 6px; box-shadow: var(--shadow-floating-small, 0 8px 24px rgba(66,74,83,.2)); }',
      '.pr-fx-floating #pr-feedback-menu { top: auto; bottom: calc(100% + 4px); }'
    ].join('\n');
    var style = document.createElement('style');
    style.id = 'pr-feedback-styles-gh';
    style.textContent = css;
    (document.head || document.documentElement).appendChild(style);
  }

  // Header actions of the PR page header (the one holding the PR tabs), else
  // the classic header's actions. null → content.js floats the button.
  function mountPoint() {
    var nav = document.querySelector('nav[aria-label="Pull request navigation"]');
    var header = nav && nav.closest('[class*="prc-PageHeader-PageHeader"]');
    var actions = header && header.querySelector('[class*="prc-PageHeader-Actions"]');
    if (!actions) actions = document.querySelector('.gh-header-actions');
    return actions ? { parent: actions, before: actions.firstElementChild } : null;
  }

  function createButton(label) {
    injectStyles();
    var container = document.createElement('div');
    container.id = 'pr-feedback-export';
    container.className = 'pr-fx-gh';

    var main = document.createElement('button');
    main.type = 'button';
    main.className = 'pr-fx-btn pr-fx-main';
    main.title = 'Download unresolved PR feedback as Markdown';
    main.innerHTML = SVG_DOWNLOAD + '<span class="pr-fx-label">' + label + '</span>';

    var toggle = document.createElement('button');
    toggle.type = 'button';
    toggle.className = 'pr-fx-btn pr-fx-toggle';
    toggle.setAttribute('aria-haspopup', 'true');
    toggle.setAttribute('aria-expanded', 'false');
    toggle.setAttribute('aria-label', 'Export options');
    toggle.innerHTML = SVG_CHEVRON;

    var menu = document.createElement('div');
    menu.id = 'pr-feedback-menu';
    menu.setAttribute('role', 'menu');
    menu.hidden = true;

    container.appendChild(main);
    container.appendChild(toggle);
    container.appendChild(menu);
    return { container: container, main: main, toggle: toggle, menu: menu };
  }

  var adapter = {
    name: 'github',
    matches: matches,
    isPrPage: isPrPage,
    prView: prView,
    prId: prId,
    prLabel: function (id) { return 'PR #' + id; },
    threadsIn: threadsIn,
    markdownRule: markdownRule,
    sortGeneralByDate: true,
    collect: collect,
    findTab: findTab,
    tabReady: tabReady,
    expandAll: expandAll,
    text: {
      generalSkipped: 'ℹ️ Resolved and outdated threads, review summaries and PR-level comments ' +
        'are listed in the **Comments** panel and on the **Conversation** tab, neither of which ' +
        'could be read from here. Export from the Conversation tab to include them.',
      noThreads: function (view, overviewRead) {
        if (view === 'overview') return ' on the Conversation tab.';
        return overviewRead
          ? ' in the Comments panel. If you expected some, check the panel’s filters and try again.'
          : ' in the Files changed diff. The **Conversation** tab lists every thread — export from there.';
      },
      missingButtonNote: function () { return ''; },
      menuUnresolved: 'Unresolved threads + PR comments',
      menuAll: 'Incl. resolved threads',
      disabledTitle: 'Open the Conversation or Files changed tab to export'
    },
    button: {
      create: createButton,
      mountPoint: mountPoint,
      float: function (el) { el.classList.add('pr-fx-floating'); },
      dock: function (el) { el.classList.remove('pr-fx-floating'); }
    }
  };

  PRFX.platforms.push(adapter);
  PRFX.github = adapter;
})(typeof globalThis !== 'undefined' ? globalThis : this);
