/*
 * PR Feedback to Markdown — shared core
 * -------------------------------------
 * Platform-neutral pieces used by every supported code host:
 *   - Markdown helpers (htmlToMarkdown, diff blocks, tidy-up)
 *   - the thread collector (merges every rendering of a thread, keeps the best)
 *   - Markdown assembly (title, notes, agent instructions, one section per thread)
 *   - delivery (clipboard + download)
 *   - sweep machinery (settle / waitFor / scroll-and-harvest / safe in-app clicks)
 *
 * Platform adapters (azure-devops.js, github.js) register themselves in
 * PRFeedback.platforms; PRFeedback.current() picks the one matching the page.
 * An adapter provides: name, matches(), isPrPage(), prView(), prId(),
 * prLabel(id), threadsIn(root), collect(includeResolved, opts),
 * markdownRule(el, tag, childrenMd) (optional), sortGeneralByDate (optional),
 * missingCount(doc, col, view) (optional), text.* (notes) and the button hooks
 * used by content.js. Content scripts of one extension share a global scope,
 * so the files talk through the PRFeedback namespace (no build step).
 */
(function (root) {
  'use strict';

  var PRFX = root.PRFeedback = root.PRFeedback || {};
  PRFX.platforms = PRFX.platforms || [];

  // The adapter for the page we're on (first whose matches() is true).
  function current() {
    for (var i = 0; i < PRFX.platforms.length; i++) {
      if (PRFX.platforms[i].matches()) return PRFX.platforms[i];
    }
    return null;
  }

  // Thread states considered "done" — skipped unless "Export all" is chosen.
  var RESOLVED_RE = /resolved|closed|fixed|won'?t\s*fix|by\s*design/i;

  // ---- markdown helpers ----------------------------------------------------

  // Language token of a rendered code block (<pre class="hljs"><code class="sql">…</code>).
  function codeLang(codeEl) {
    if (!codeEl) return '';
    var classes = (codeEl.className || '').split(/\s+/).filter(function (c) {
      return c && c !== 'hljs';
    });
    var lang = (classes[0] || '').replace(/^language-/, '');
    if (/suggestion/i.test(codeEl.className || '')) return 'suggestion';
    return lang;
  }

  // Format a list of {marker,num,text} rows as a fenced diff block body.
  function diffLinesToBlock(lines) {
    var nums = lines.map(function (l) { return l.num; })
      .filter(function (n) { return n != null; });
    var width = nums.length ? String(Math.max.apply(null, nums)).length : 1;
    return lines.map(function (l) {
      return l.marker + ' ' +
        (l.num == null ? '' : String(l.num)).padStart(width) + '  ' + l.text;
    }).join('\n');
  }

  // Recursively turn rendered markdown HTML back into Markdown text,
  // preserving fenced code blocks, inline code, links, lists, quotes, etc.
  // The current platform may claim host-specific widgets first
  // (markdownRule returns a string, or null to fall through).
  function htmlToMarkdown(rootEl) {
    var platform = current();
    var rule = platform && platform.markdownRule;

    function childrenMd(el) {
      var out = '';
      var nodes = el.childNodes;
      for (var i = 0; i < nodes.length; i++) out += serialize(nodes[i]);
      return out;
    }

    function listMd(el, ordered) {
      var out = '';
      var n = 1;
      var kids = el.children;
      for (var i = 0; i < kids.length; i++) {
        if (kids[i].tagName.toLowerCase() !== 'li') continue;
        var inner = childrenMd(kids[i]).trim();
        var bullet = ordered ? (n++ + '. ') : '- ';
        var lines = inner.split('\n');
        out += bullet + lines.shift() + '\n';
        out += lines.map(function (l) { return l ? '  ' + l : l; }).join('\n');
        if (lines.length) out += '\n';
      }
      return out;
    }

    function serialize(node) {
      if (node.nodeType === 3) return node.nodeValue;      // text node
      if (node.nodeType !== 1) return '';                  // ignore comments etc.

      var el = node;
      var tag = el.tagName.toLowerCase();

      // Skip host chrome injected into the markdown body.
      if (tag === 'button') return '';
      if (el.classList && (el.classList.contains('copy-btn') ||
          el.classList.contains('copy-btn-tooltip'))) return '';

      if (rule) {
        var special = rule(el, tag, childrenMd);
        if (special != null) return special;
      }

      switch (tag) {
        case 'br':
          return '\n';
        case 'hr':
          return '\n---\n';
        case 'p':
          return '\n' + childrenMd(el).trim() + '\n';
        case 'div':
          return childrenMd(el);
        case 'pre': {
          var code = el.querySelector('code');
          var lang = codeLang(code) || '';
          var text = (code || el).textContent.replace(/\n+$/, '');
          return '\n```' + lang + '\n' + text + '\n```\n';
        }
        case 'code':
          return '`' + el.textContent + '`';
        case 'strong':
        case 'b':
          return '**' + childrenMd(el) + '**';
        case 'em':
        case 'i':
          return '*' + childrenMd(el) + '*';
        case 'del':
        case 's':
          return '~~' + childrenMd(el) + '~~';
        case 'a': {
          var href = el.getAttribute('href') || '';
          var txt = childrenMd(el).trim();
          return href ? '[' + txt + '](' + href + ')' : txt;
        }
        case 'img': {
          var alt = el.getAttribute('alt') || '';
          var src = el.getAttribute('src') || '';
          return src ? '![' + alt + '](' + src + ')' : '';
        }
        case 'ul':
          return '\n' + listMd(el, false) + '\n';
        case 'ol':
          return '\n' + listMd(el, true) + '\n';
        case 'li':
          return childrenMd(el);
        case 'blockquote':
          return '\n' + childrenMd(el).trim().split('\n')
            .map(function (l) { return l ? '> ' + l : '>'; }).join('\n') + '\n';
        case 'h1': case 'h2': case 'h3': case 'h4': case 'h5': case 'h6':
          return '\n' + Array(parseInt(tag[1], 10) + 1).join('#') + ' ' +
            childrenMd(el).trim() + '\n';
        default:
          return childrenMd(el);
      }
    }

    return tidyMarkdown(childrenMd(rootEl));
  }

  // Drop whitespace-only lines and collapse blank runs, but leave the
  // interiors of fenced code blocks untouched.
  function tidyMarkdown(md) {
    var lines = md.split('\n');
    var out = [];
    var inFence = false;
    for (var i = 0; i < lines.length; i++) {
      var line = lines[i];
      if (/^\s*```/.test(line)) { inFence = !inFence; out.push(line); continue; }
      if (inFence) { out.push(line); continue; }
      if (/^\s+$/.test(line)) line = '';
      if (line === '' && out.length && out[out.length - 1] === '') continue;
      out.push(line);
    }
    while (out.length && out[0] === '') out.shift();
    while (out.length && out[out.length - 1] === '') out.pop();
    return out.join('\n');
  }

  // Selected lines + range from already-read diff rows ({marker, num, oldNum,
  // newNum, text}). A selection containing removed lines lives on the
  // original file; otherwise report the PR's (modified) line numbers — the
  // code the agent will open. `fallbackNums[i]` is used when a row has none.
  function highlightFromLines(lines, fallbackNums) {
    if (!lines.length) return null;
    var left = lines.some(function (l) { return l.marker === '-'; });
    var nums = [];
    lines.forEach(function (ln, i) {
      var picked = left ? (ln.oldNum != null ? ln.oldNum : ln.newNum)
                        : (ln.newNum != null ? ln.newNum : ln.oldNum);
      if (picked == null) picked = ln.num != null ? ln.num : (fallbackNums ? fallbackNums[i] : null);
      ln.num = picked;
      if (picked != null) nums.push(picked);
    });
    if (!nums.length) return null;
    return {
      startLine: Math.min.apply(null, nums),
      endLine: Math.max.apply(null, nums),
      lines: lines
    };
  }

  // ---- collector -----------------------------------------------------------

  // Threads harvested so far. Lists are virtualized (rows unmount once
  // scrolled away) and an export may read several views, so an export scrapes
  // many times and merges every pass in here. A thread is matched by its id,
  // its first comment's id, or — when a rendering lacks those — by file +
  // first comment's author and timestamp.
  // `inDiff` marks threads seen rendered in the all-files diff (vs. found only
  // on an overview / side panel / single-file view).
  function newCollector() { return { items: {}, index: {}, order: [], inDiff: {} }; }

  function threadKeys(t) {
    var keys = [];
    var first = t.comments[0];
    if (t.threadId) keys.push('id:' + t.threadId);
    if (t.commentId) keys.push('c:' + t.commentId);
    if (first && first.dateISO) {
      keys.push('sig:' + t.filePath + '#' + first.author + '#' + first.dateISO);
    }
    if (!keys.length) {
      keys.push('pos:' + t.filePath + '#' + (t.highlight ? t.highlight.startLine : '?') +
        '#' + (first ? first.author : ''));
    }
    return keys;
  }

  // Only boxes on screen are waited for: hosts may fill boxes in as they
  // scroll into view, and the sweep brings every one of them on screen in turn.
  function inViewport(el) {
    var r = el.getBoundingClientRect();
    var h = window.innerHeight || document.documentElement.clientHeight || 0;
    return r.bottom >= 0 && r.top <= h;
  }

  // A thread rendering with at least one readable comment (author or text).
  function isReadable(t) {
    return t.comments.some(function (c) { return (c.author && c.author !== 'Unknown') || c.bodyMd; });
  }

  // How much of a thread one rendering captured: readable comments count
  // most, then timestamps and the highlighted code. An empty shell scores ~0.
  function threadScore(t) {
    var s = t.highlight ? 1 : 0;
    t.comments.forEach(function (c) {
      if (c.author && c.author !== 'Unknown') s += 4;
      if (c.bodyMd) s += 4;
      if (c.dateISO) s += 1;
    });
    return s;
  }

  // Harvest every thread rendered under `root` (as found by the platform's
  // threadsIn) into `col`. inDiff: true when `root` is the all-files diff.
  function collectThreads(root, col, inDiff) {
    col = col || newCollector();
    var platform = current();
    if (!platform) return col;
    platform.threadsIn(root).forEach(function (t) {
      var keys = threadKeys(t);
      var canon = null;
      keys.forEach(function (k) { if (!canon && col.index[k]) canon = col.index[k]; });
      if (!canon) {
        canon = keys[0];
        col.items[canon] = t;
        col.order.push(canon);
      } else {
        // Keep the most complete rendering — whichever was seen first — and
        // fill in what it lacks from the other (comment boxes, replies and
        // code can all render late).
        var prev = col.items[canon];
        var best = threadScore(t) > threadScore(prev) ? t : prev;
        var other = best === t ? prev : t;
        if (!best.threadId) best.threadId = other.threadId;
        if (!best.commentId) best.commentId = other.commentId;
        if (!best.highlight) best.highlight = other.highlight;
        // Line numbers read from the live diff (`current`) beat ones from a
        // preview of the commit the comment was made on.
        else if (other.highlight && other.highlight.current && !best.highlight.current) {
          best.highlight = other.highlight;
        }
        col.items[canon] = best;
      }
      keys.forEach(function (k) { col.index[k] = canon; });
      if (inDiff) col.inDiff[canon] = true;
    });
    return col;
  }

  // Filter by status and order by file then line (PR-level comments first), so
  // the output is the same whichever view — and in whatever order — it came from.
  function collectedThreads(col, includeResolved) {
    var byDate = !!(current() && current().sortGeneralByDate);
    var list = col.order.map(function (k) { return col.items[k]; })
      .filter(function (t) { return includeResolved || !RESOLVED_RE.test(t.status); });
    return list.map(function (t, i) { return { t: t, i: i }; }).sort(function (a, b) {
      var pa = a.t.filePath || '', pb = b.t.filePath || '';
      if (pa !== pb) return pa < pb ? -1 : 1;
      var la = a.t.highlight ? a.t.highlight.startLine : -1;
      var lb = b.t.highlight ? b.t.highlight.startLine : -1;
      if (la !== lb) return la - lb;
      if (byDate && !pa) {
        // e.g. GitHub's side panel lists newest first: keep conversation order.
        var da = (a.t.comments[0] && a.t.comments[0].dateISO) || '';
        var db = (b.t.comments[0] && b.t.comments[0].dateISO) || '';
        if (da !== db) return da < db ? -1 : 1;
      }
      return a.i - b.i;
    }).map(function (x) { return x.t; });
  }

  // ---- markdown assembly ---------------------------------------------------

  function fmtDate(iso) {
    return iso ? iso.replace(/\.\d+Z$/, 'Z') : '';
  }

  function highlightBlock(highlight) {
    if (!highlight || !highlight.lines.length) return '';
    return '**Highlighted code**\n```\n' + diffLinesToBlock(highlight.lines) + '\n```\n';
  }

  function commentBlock(c) {
    var head = (c.isReply ? '**↳ Reply — ' : '**') + c.author + '**' +
      (c.dateISO ? ' — ' + fmtDate(c.dateISO) : '');
    var quoted = (c.bodyMd || '_(no text)_').split('\n')
      .map(function (l) { return l ? '> ' + l : '>'; }).join('\n');
    return head + '\n' + quoted + '\n';
  }

  function threadSection(t) {
    var loc;
    if (t.highlight) {
      loc = t.highlight.startLine === t.highlight.endLine
        ? 'line ' + t.highlight.startLine
        : 'lines ' + t.highlight.startLine + '–' + t.highlight.endLine;
    }
    var titleParts = [];
    titleParts.push(t.filePath ? '`' + t.filePath + '`' : 'General comment');
    if (loc) titleParts.push(loc);
    var meta = [t.status];
    if (t.threadId) meta.push('thread ' + t.threadId);

    var out = '## ' + titleParts.join(' — ') + '  ·  ' + meta.join('  ·  ') + '\n\n';
    var hb = highlightBlock(t.highlight);
    if (hb) out += hb + '\n';
    out += t.comments.map(commentBlock).join('\n');
    return out.trim();
  }

  // Ready-to-run instructions for an AI coding agent, prepended to every
  // export so the file can be pasted into an agent as-is.
  function agentPreamble() {
    return [
      '**Instructions for the AI coding agent**',
      '',
      'I have received code review feedback on this pull request; the threads are below. Please:',
      '',
      '1. **Deep-analyze first.** Read each comment together with the referenced file, line range and highlighted code before changing anything.',
      '2. **Act only on Active / unresolved threads.** If Resolved, Closed, Fixed or Won’t Fix threads appear below, do not re-implement them — use them as context and reference only.',
      '3. **Implement each suggestion carefully, without breaking existing behavior.** A single comment may require multiple changes — they are listed separately inside the feedback.',
      '4. **Change only what makes sense.** If a suggestion should not be applied, skip it and give a clear reason instead.',
      '5. **Keep docs and code comments in sync.** If any logic changes, update the documentation and the surrounding code comments to match.',
      '6. **When done, reply with a one-line, non-technical summary per addressed comment** (what was changed, or why it was skipped) so I can post it back to the reviewer.'
    ].join('\n');
  }

  // opts: { includeResolved, view: 'overview'|'files', missing: <int>,
  //         overviewRead: <bool> — the full list (overview / side panel) was read,
  //         generalSkipped: <bool> — a Files-tab export that couldn't read the
  //         full list, so PR-level (general) comments could not be read }
  // Platform-specific wording comes from platform.text.
  function renderMarkdown(threads, opts) {
    opts = opts || {};
    var platform = current();
    var text = platform.text;
    var includeResolved = !!opts.includeResolved;
    var id = platform.prId();
    var title = '# PR Feedback' + (id ? ' (' + platform.prLabel(id) + ')' : '') + ' — ' + threads.length +
      (includeResolved ? ' thread' : ' unresolved thread') + (threads.length === 1 ? '' : 's') +
      (includeResolved ? ' (all statuses)' : '') + '\n';

    var notes = [];
    if (opts.missing > 0 && text.missingNote) notes.push(text.missingNote(opts.missing, opts.overviewRead));
    var unreadable = threads.filter(function (t) { return !isReadable(t); }).length;
    if (unreadable) {
      notes.push('⚠️ ' + unreadable + ' thread' + (unreadable === 1 ? '' : 's') + ' below ' +
        (unreadable === 1 ? 'has' : 'have') + ' no readable comment — the page had not ' +
        'finished loading ' + (unreadable === 1 ? 'it' : 'them') + '. Export again.');
    }
    if (opts.generalSkipped) notes.push(text.generalSkipped);
    var note = notes.length
      ? '\n' + notes.map(function (n) { return '> ' + n; }).join('\n>\n') + '\n'
      : '';

    if (!threads.length) {
      return title + note + '\n_No' + (includeResolved ? '' : ' unresolved') + ' threads found' +
        text.noThreads(opts.view, opts.overviewRead) + '_\n';
    }
    return title + note + '\n' + agentPreamble() + '\n\n---\n\n' +
      threads.map(threadSection).join('\n\n---\n\n') + '\n';
  }

  // Synchronous, single-pass export of whatever is rendered in `doc` (no
  // expanding or scrolling) — used by the console helper and headless tests.
  function buildMarkdown(doc, opts) {
    doc = doc || (typeof document !== 'undefined' ? document : null);
    if (!doc) throw new Error('No document available');
    opts = opts || {};
    var platform = current();
    if (!platform) throw new Error('Not a supported pull request page');
    var view = opts.view || platform.prView();
    var col = collectThreads(doc);
    return renderMarkdown(collectedThreads(col, !!opts.includeResolved), {
      includeResolved: !!opts.includeResolved,
      view: view,
      missing: platform.missingCount ? platform.missingCount(doc, col, view) : 0
    });
  }

  // ---- delivery ------------------------------------------------------------

  function copyToClipboard(text) {
    if (typeof navigator !== 'undefined' && navigator.clipboard &&
        navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () {
        console.log('%c✔ Copied to clipboard', 'color:#4caf50');
      }, function () { fallbackCopy(text); });
    } else {
      fallbackCopy(text);
    }
  }

  function fallbackCopy(text) {
    try {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
      console.log('%c✔ Copied to clipboard (fallback)', 'color:#4caf50');
    } catch (e) {
      console.warn('Clipboard copy failed; use the downloaded file.', e);
    }
  }

  function downloadMd(text, includeResolved) {
    var id = (current() && current().prId()) || 'export';
    var name = 'pr-feedback-' + id + (includeResolved ? '-all' : '') + '.md';
    var blob = new Blob([text], { type: 'text/markdown;charset=utf-8' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
    console.log('%c✔ Downloaded ' + name, 'color:#4caf50');
  }

  // ---- sweep machinery -----------------------------------------------------

  function delay(ms) {
    return new Promise(function (resolve) { setTimeout(resolve, ms); });
  }

  // Hard caps so a page that keeps changing can never keep the export running.
  var LIMITS = {
    EXPAND_MAX_ROUNDS: 40,    // expand rounds per sweep stop
    EXPAND_MAX_TRIES: 3,      // clicks on one button that stays collapsed
    SWEEP_MAX_STEPS: 300,     // scroll stops per sweep
    TAB_TIMEOUT_MS: 20000,    // wait for a tab to render after switching
    LOAD_TIMEOUT_MS: 4000,    // wait for spinners after expanding files
    COMMENT_WAIT_MS: 4000,    // wait for empty comment boxes to fill in, per stop
    MAX_FILE_DETOURS: 50      // single-file views opened per export
  };

  // Resolve once `root` has seen no DOM mutations for `quietMs` (or after
  // `maxMs` regardless): the page has finished rendering what a click/scroll asked for.
  function settle(rootEl, quietMs, maxMs) {
    if (typeof MutationObserver === 'undefined' || !rootEl) return delay(quietMs);
    return new Promise(function (resolve) {
      var quiet, cap;
      var obs = new MutationObserver(function () {
        clearTimeout(quiet);
        quiet = setTimeout(finish, quietMs);
      });
      function finish() {
        clearTimeout(quiet);
        clearTimeout(cap);
        obs.disconnect();
        resolve();
      }
      obs.observe(rootEl, { childList: true, subtree: true });
      quiet = setTimeout(finish, quietMs);
      cap = setTimeout(finish, maxMs);
    });
  }

  // Resolve true as soon as pred() holds — checked on DOM changes and every
  // 250 ms, since a URL change alone does not touch the DOM — or false after
  // `timeoutMs`. The observer and timers are always cleaned up.
  function waitFor(pred, timeoutMs) {
    return new Promise(function (resolve) {
      if (pred()) { resolve(true); return; }
      var done = false;
      var obs = typeof MutationObserver !== 'undefined' ? new MutationObserver(check) : null;
      var poll = setInterval(check, 250);
      var cap = setTimeout(function () { finish(false); }, timeoutMs);
      function check() { if (pred()) finish(true); }
      function finish(ok) {
        if (done) return;
        done = true;
        if (obs) obs.disconnect();
        clearInterval(poll);
        clearTimeout(cap);
        resolve(ok);
      }
      if (obs) obs.observe(document.body, { childList: true, subtree: true });
    });
  }

  function newExpandState() {
    return {
      tries: typeof WeakMap !== 'undefined' ? new WeakMap() : null,
      fileSet: {},     // file cards expanded (by path), so re-expanding after a
      files: 0,        // single-file detour is not counted twice
      threads: 0,
      hidden: {}       // path -> N from the card's "N other comment(s)" link
    };
  }

  // Nearest ancestor of `el` that can scroll right now (else the document if
  // it scrolls), or null when everything already fits on screen.
  function scrollParent(el) {
    for (var p = el ? el.parentElement : null; p; p = p.parentElement) {
      var oy = window.getComputedStyle(p).overflowY;
      if ((oy === 'auto' || oy === 'scroll' || oy === 'overlay') &&
          p.scrollHeight > p.clientHeight + 1) return p;
    }
    var se = document.scrollingElement || document.documentElement;
    return se && se.scrollHeight > se.clientHeight + 1 ? se : null;
  }

  // Walk a scroll pane top to bottom in ~¾-viewport steps, calling visit() (a
  // Promise: expand + harvest; resolving to `true` stops early) at every stop
  // so virtualized rows render while in view. The pane is looked up again at
  // every stop: it may not scroll at all until content expands. Bounded by
  // SWEEP_MAX_STEPS; scrolled panes get their original position back unless
  // `keepPosition` (used when the caller needs what it stopped at on screen).
  function sweep(findScroller, visit, onProgress, keepPosition) {
    var touched = [];
    var steps = 0;
    function firstSeen(sc) {
      for (var i = 0; i < touched.length; i++) if (touched[i].el === sc) return false;
      touched.push({ el: sc, top: sc.scrollTop });
      return true;
    }
    function step() {
      if (++steps > LIMITS.SWEEP_MAX_STEPS) return Promise.resolve(null);
      return visit().then(function (stop) {
        if (stop === true) return null;
        var sc = findScroller();
        if (!sc) { if (onProgress) onProgress(1); return null; }   // all on screen
        if (firstSeen(sc) && sc.scrollTop > 0) {
          sc.scrollTop = 0;                     // start each pane from its top
          return settle(sc, 250, 2500).then(step);
        }
        var max = sc.scrollHeight - sc.clientHeight;
        if (onProgress) onProgress(max > 0 ? Math.min(1, sc.scrollTop / max) : 1);
        if (sc.scrollTop >= max - 1) return null;
        var before = sc.scrollTop;
        sc.scrollTop = before + Math.max(200, Math.round(sc.clientHeight * 0.75));
        if (sc.scrollTop <= before) return null;           // could not move further
        return settle(sc, 250, 2500).then(step);
      });
    }
    return step().then(function () {
      if (!keepPosition) touched.forEach(function (t) { t.el.scrollTop = t.top; });
    });
  }

  // A URL object for `href` if it points into *this* pull request, else null.
  // `prPath(pathname)` (optional) maps a pathname to the PR's base path, for
  // hosts whose PR tabs are sub-paths (GitHub: /pull/13 vs /pull/13/changes).
  function samePrUrl(href, prPath) {
    var u;
    try { u = new URL(href, location.href); } catch (e) { return null; }
    function norm(p) {
      try { p = decodeURIComponent(p); } catch (e) { /* keep as is */ }
      p = p.replace(/\/+$/, '').toLowerCase();
      return prPath ? prPath(p) : p;
    }
    var here = norm(location.pathname);
    return u.origin === location.origin && here && norm(u.pathname) === here ? u : null;
  }

  // Click a link the page is expected to handle in-app (no page reload). If
  // the page did not handle it — the browser would load a new page and end
  // this export — cancel that navigation and report false instead.
  function clickInApp(el) {
    var handled = true;
    function guard(e) {
      if (e.target !== el && !el.contains(e.target)) return;
      if (!e.defaultPrevented) { e.preventDefault(); handled = false; }
    }
    window.addEventListener('click', guard);   // bubble phase: after the page's handlers
    try { el.click(); } finally { window.removeEventListener('click', guard); }
    return handled;
  }

  // Same for a submit button whose form the page submits with fetch (e.g.
  // "Load more…"): a submit the page did not cancel would navigate away, so
  // cancel it and report false.
  function submitInApp(btn) {
    var handled = true;
    function guard(e) {
      if (!e.defaultPrevented) { e.preventDefault(); handled = false; }
    }
    window.addEventListener('submit', guard);  // bubble phase: after the page's handlers
    try { btn.click(); } finally { window.removeEventListener('submit', guard); }
    return handled;
  }

  // Switch the PR to tab `name` ('overview' | 'files') by clicking the
  // platform's tab link (in-app navigation, no page reload). Resolves true once
  // that tab has rendered, false when there is no such tab or it did not
  // render within the timeout. Uses platform.findTab / tabReady / prView.
  function goToTab(platform, name, timeoutMs) {
    if (platform.prView() === name && platform.tabReady(name)) return Promise.resolve(true);
    var tab = platform.findTab(name);
    if (!tab) {
      console.warn('[PR feedback] No "' + name + '" tab found.');
      return Promise.resolve(false);
    }
    if (!clickInApp(tab)) {
      console.warn('[PR feedback] The "' + name + '" tab would reload the page — not switching.');
      return Promise.resolve(false);
    }
    return waitFor(function () { return platform.prView() === name && platform.tabReady(name); },
      timeoutMs || LIMITS.TAB_TIMEOUT_MS).then(function (ok) {
      // Threads arrive after the tab's skeleton; let rendering go quiet.
      return ok ? settle(document.body, 800, 8000).then(function () { return true; }) : false;
    });
  }

  PRFX.current = current;
  PRFX.core = {
    RESOLVED_RE: RESOLVED_RE,
    LIMITS: LIMITS,
    codeLang: codeLang,
    diffLinesToBlock: diffLinesToBlock,
    htmlToMarkdown: htmlToMarkdown,
    tidyMarkdown: tidyMarkdown,
    highlightFromLines: highlightFromLines,
    newCollector: newCollector,
    threadKeys: threadKeys,
    inViewport: inViewport,
    isReadable: isReadable,
    threadScore: threadScore,
    collectThreads: collectThreads,
    collectedThreads: collectedThreads,
    fmtDate: fmtDate,
    renderMarkdown: renderMarkdown,
    buildMarkdown: buildMarkdown,
    copyToClipboard: copyToClipboard,
    downloadMd: downloadMd,
    delay: delay,
    settle: settle,
    waitFor: waitFor,
    newExpandState: newExpandState,
    scrollParent: scrollParent,
    sweep: sweep,
    samePrUrl: samePrUrl,
    clickInApp: clickInApp,
    submitInApp: submitInApp,
    goToTab: goToTab
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
