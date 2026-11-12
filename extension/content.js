/*
 * Azure DevOps PR Feedback Exporter — content script
 * ---------------------------------------------------
 * On any Azure DevOps pull request page this injects an "Export feedback"
 * split button into the PR header (next to Approve):
 *   - main button  → download UNRESOLVED feedback as Markdown
 *   - dropdown ▾   → "Export all" (incl. Resolved / Closed / Fixed / Won't Fix)
 *
 * Each export contains, per thread: file path, line number/range, the
 * highlighted code (with +/- diff markers), code suggestions, the original
 * comment, and all replies — with authors and timestamps, code blocks kept
 * verbatim. The result is copied to the clipboard AND downloaded as .md.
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
(function () {
  'use strict';

  // Thread states considered "done" — skipped unless "Export all" is chosen.
  var RESOLVED_RE = /resolved|closed|fixed|won'?t\s*fix|by\s*design/i;

  // ---- helpers -------------------------------------------------------------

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

  // Render an Azure DevOps inline "Suggested change" widget as a diff block.
  function renderSuggestion(wrapper) {
    var diff = wrapper.querySelector('.repos-summary-code-diff');
    if (!diff) return '';
    var lines = [];
    Array.prototype.forEach.call(
      diff.querySelectorAll('.repos-diff-contents-row'),
      function (r) { var ln = readDiffRow(r); if (ln) lines.push(ln); });
    if (!lines.length) return '';
    return '\n**Suggested change**\n```\n' + diffLinesToBlock(lines) + '\n```\n';
  }

  // Recursively turn rendered markdown HTML back into Markdown text,
  // preserving fenced code blocks, inline code, links, lists, quotes, etc.
  function htmlToMarkdown(root) {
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

      // Skip Azure DevOps chrome injected into the markdown body.
      if (tag === 'button') return '';
      if (el.classList && (el.classList.contains('copy-btn') ||
          el.classList.contains('copy-btn-tooltip'))) return '';

      switch (tag) {
        case 'br':
          return '\n';
        case 'hr':
          return '\n---\n';
        case 'p':
          return '\n' + childrenMd(el).trim() + '\n';
        case 'div':
          // Azure DevOps inline "Suggested change" widget → render as a diff.
          if (el.querySelector('.repos-summary-code-diff') &&
              ((el.id && el.id.indexOf('md-transform-replacement-') === 0) ||
               /subtle-border/.test(el.className || ''))) {
            return renderSuggestion(el);
          }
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

    return tidyMarkdown(childrenMd(root));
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
      var bodyMd = body ? htmlToMarkdown(body) : '';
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

  // Threads harvested so far. Both tabs virtualize their lists (rows unmount
  // once scrolled away) and a Files-tab export also reads the Overview tab, so
  // an export scrapes many times and merges every pass in here. A thread is
  // matched by its id, or — when one rendering lacks the id (no reply box) —
  // by file + first comment's author and timestamp.
  // `inDiff` marks threads seen rendered in the all-files diff (vs. found only
  // on the Overview or in a single-file view).
  function newCollector() { return { items: {}, index: {}, order: [], inDiff: {} }; }

  function threadKeys(t) {
    var keys = [];
    var first = t.comments[0];
    if (t.threadId) keys.push('id:' + t.threadId);
    if (first && first.dateISO) {
      keys.push('sig:' + t.filePath + '#' + first.author + '#' + first.dateISO);
    }
    if (!keys.length) {
      keys.push('pos:' + t.filePath + '#' + (t.highlight ? t.highlight.startLine : '?') +
        '#' + (first ? first.author : ''));
    }
    return keys;
  }

  // A comment box that hasn't rendered its content yet (ADO fills them in
  // asynchronously, e.g. right after the Overview tab opens): no author, no
  // timestamp, no text.
  function viewerIsEmpty(v) {
    return !v.querySelector('div.markdown-content, span.font-weight-semibold.text-ellipsis, ' +
      '.repos-comment-header-persona, time');
  }

  // Only boxes on screen are waited for: ADO may fill boxes in as they scroll
  // into view, and the sweep brings every one of them on screen in turn.
  function inViewport(el) {
    var r = el.getBoundingClientRect();
    var h = window.innerHeight || document.documentElement.clientHeight || 0;
    return r.bottom >= 0 && r.top <= h;
  }

  function hasEmptyViewers() {
    return Array.prototype.some.call(document.querySelectorAll('div.repos-comment-viewer'),
      function (v) { return viewerIsEmpty(v) && inViewport(v); });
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

  // inDiff: true when `root` is the all-files diff (see newCollector).
  function collectThreads(root, col, inDiff) {
    col = col || newCollector();
    Array.prototype.forEach.call(
      root.querySelectorAll('div.repos-discussion-thread'), function (el) {
        if (!el.querySelector('.repos-comment-viewer')) return;
        var t = extractThread(el);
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
          if (!best.highlight) best.highlight = other.highlight;
          col.items[canon] = best;
        }
        keys.forEach(function (k) { col.index[k] = canon; });
        if (inDiff) col.inDiff[canon] = true;
      });
    return col;
  }

  // Readable threads of `path` collected so far that the all-files diff never
  // showed (an empty shell doesn't count — it still needs reading).
  function hiddenThreadsCollected(col, path) {
    return col.order.filter(function (k) {
      var t = col.items[k];
      return !col.inDiff[k] && t.filePath === path && isReadable(t);
    }).length;
  }

  // Filter by status and order by file then line (PR-level comments first), so
  // the output is the same whichever tab — and in whatever order — it came from.
  function collectedThreads(col, includeResolved) {
    var list = col.order.map(function (k) { return col.items[k]; })
      .filter(function (t) { return includeResolved || !RESOLVED_RE.test(t.status); });
    return list.map(function (t, i) { return { t: t, i: i }; }).sort(function (a, b) {
      var pa = a.t.filePath || '', pb = b.t.filePath || '';
      if (pa !== pb) return pa < pb ? -1 : 1;
      var la = a.t.highlight ? a.t.highlight.startLine : -1;
      var lb = b.t.highlight ? b.t.highlight.startLine : -1;
      return (la - lb) || (a.i - b.i);
    }).map(function (x) { return x.t; });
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

  function prId() {
    if (typeof location === 'undefined') return null;
    var m = (location.pathname || '').match(/pullrequest\/(\d+)/i);
    return m ? m[1] : null;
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
  //         overviewRead: <bool> — the Overview feed was read too,
  //         generalSkipped: <bool> — Files-tab export that couldn't open the
  //         Overview, so PR-level (general) comments could not be read }
  function renderMarkdown(threads, opts) {
    opts = opts || {};
    var includeResolved = !!opts.includeResolved;
    var id = prId();
    var title = '# PR Feedback' + (id ? ' (PR !' + id + ')' : '') + ' — ' + threads.length +
      (includeResolved ? ' thread' : ' unresolved thread') + (threads.length === 1 ? '' : 's') +
      (includeResolved ? ' (all statuses)' : '') + '\n';

    var notes = [];
    if (opts.missing > 0) {
      notes.push('⚠️ ' + opts.missing + ' more comment thread' +
        (opts.missing === 1 ? ' is' : 's are') + ' listed in the file tree but could not be ' +
        'read (usually because ' + (opts.missing === 1 ? 'it sits' : 'they sit') +
        ' on lines hidden between diff hunks)' + (opts.overviewRead
          ? '. Set the Overview feed filter to "Show everything" and export again.'
          : '. Export from the **Overview** tab to include every thread.'));
    }
    var unreadable = threads.filter(function (t) { return !isReadable(t); }).length;
    if (unreadable) {
      notes.push('⚠️ ' + unreadable + ' thread' + (unreadable === 1 ? '' : 's') + ' below ' +
        (unreadable === 1 ? 'has' : 'have') + ' no readable comment — the page had not ' +
        'finished loading ' + (unreadable === 1 ? 'it' : 'them') + '. Export again.');
    }
    if (opts.generalSkipped) {
      notes.push('ℹ️ PR-level (general) comments are only listed on the **Overview** tab, ' +
        'which could not be opened from here. Export from the Overview tab to include them.');
    }
    var note = notes.length
      ? '\n' + notes.map(function (n) { return '> ' + n; }).join('\n>\n') + '\n'
      : '';

    if (!threads.length) {
      return title + note + '\n_No' + (includeResolved ? '' : ' unresolved') + ' threads found' +
        (opts.view === 'overview' || opts.overviewRead
          ? ' in the activity feed. If you expected some, set the feed filter to "Show everything" and try again._\n'
          : ' in the Files diff. The **Overview** tab lists every thread — export from there._\n');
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
    var view = opts.view || prView();
    var col = collectThreads(doc);
    return renderMarkdown(collectedThreads(col, !!opts.includeResolved), {
      includeResolved: !!opts.includeResolved,
      view: view,
      missing: view === 'files' ? unrenderedThreadCount(doc, col) : 0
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
    var id = prId() || 'export';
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

  function delay(ms) {
    return new Promise(function (resolve) { setTimeout(resolve, ms); });
  }

  // Hard caps so a page that keeps changing can never keep the export running.
  var EXPAND_MAX_ROUNDS = 40;    // expand rounds per sweep stop
  var EXPAND_MAX_TRIES = 3;      // clicks on one button that stays collapsed
  var SWEEP_MAX_STEPS = 300;     // scroll stops per sweep
  var TAB_TIMEOUT_MS = 20000;    // wait for a tab to render after switching
  var LOAD_TIMEOUT_MS = 4000;    // wait for spinners after expanding files
  var COMMENT_WAIT_MS = 4000;    // wait for empty comment boxes to fill in, per stop
  var MAX_FILE_DETOURS = 50;     // single-file views opened per export

  // Resolve once `root` has seen no DOM mutations for `quietMs` (or after
  // `maxMs` regardless): ADO has finished rendering what a click/scroll asked for.
  function settle(root, quietMs, maxMs) {
    if (typeof MutationObserver === 'undefined' || !root) return delay(quietMs);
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
      obs.observe(root, { childList: true, subtree: true });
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
        return !state.tries || (state.tries.get(b) || 0) < EXPAND_MAX_TRIES;
      });
      if (!btns.length || n >= EXPAND_MAX_ROUNDS) return Promise.resolve(state);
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
    return expandCollapsed(prView(), newExpandState()).then(function (s) {
      return s.files + s.threads;
    });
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

  // Walk the tab's scroll pane top to bottom in ~¾-viewport steps, calling
  // visit() (a Promise: expand + harvest; resolving to `true` stops early) at
  // every stop so virtualized rows render while in view. The pane is looked up
  // again at every stop: while the files are still collapsed it may not scroll
  // at all, and only becomes scrollable once they expand. Bounded by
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
      if (++steps > SWEEP_MAX_STEPS) return Promise.resolve(null);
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

  // ---- Files tab: threads on lines the diff doesn't show --------------------
  // A card whose threads sit on lines folded between hunks shows an info bar
  // with a link "N other comment(s)" to the file's single-file view, which
  // does render every thread of the file.

  // A URL object for `href` if it points into *this* pull request, else null.
  function samePrUrl(href) {
    var u;
    try { u = new URL(href, location.href); } catch (e) { return null; }
    function norm(p) {
      try { p = decodeURIComponent(p); } catch (e) { /* keep as is */ }
      return p.replace(/\/+$/, '').toLowerCase();
    }
    return u.origin === location.origin && norm(u.pathname) === norm(location.pathname) ? u : null;
  }

  // The file a link to this PR's single-file view opens, or ''.
  function linkFilePath(href) {
    var u = samePrUrl(href);
    var p = u ? u.searchParams.get('path') : '';
    return p && p !== '/' ? p : '';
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
    return waitFor(onAllFilesView, timeoutMs || TAB_TIMEOUT_MS).then(function (ok) {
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
          .then(function () { return waitFor(function () { return !hasEmptyViewers(); }, COMMENT_WAIT_MS); })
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
    }).slice(0, MAX_FILE_DETOURS);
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
          LOAD_TIMEOUT_MS);
      }).then(function () {
        // Don't read comment boxes that are still empty shells.
        return waitFor(function () { return !hasEmptyViewers(); }, COMMENT_WAIT_MS);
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
    var u = samePrUrl(href);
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

  // Switch the PR to tab `name` by clicking its tab (in-app navigation, no page
  // reload). Resolves true once that tab has rendered, false when there is no
  // such tab or it did not render within the timeout.
  function goToTab(name, timeoutMs) {
    if (prView() === name && tabReady(name)) return Promise.resolve(true);
    var tab = findTab(name);
    if (!tab) {
      console.warn('[PR feedback] No "' + name + '" tab found. Tabs on the page: ' +
        JSON.stringify(Array.prototype.map.call(document.querySelectorAll('[role="tab"]'),
          function (t) { return t.textContent.trim().slice(0, 30); })));
      return Promise.resolve(false);
    }
    if (!clickInApp(tab)) {
      console.warn('[PR feedback] The "' + name + '" tab would reload the page — not switching.');
      return Promise.resolve(false);
    }
    return waitFor(function () { return prView() === name && tabReady(name); },
      timeoutMs || TAB_TIMEOUT_MS).then(function (ok) {
      // Threads arrive after the tab's skeleton; let rendering go quiet.
      return ok ? settle(document.body, 800, 8000).then(function () { return true; }) : false;
    });
  }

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
  function collectPRFeedback(includeResolved, opts) {
    opts = opts || {};
    var startView = opts.view || prView() || 'files';
    var col = newCollector();
    var state = newExpandState();
    state.timeoutMs = opts.tabTimeoutMs || TAB_TIMEOUT_MS;
    var overviewRead = false;
    function report(stage, f) { if (opts.onProgress) opts.onProgress(f, stage); }
    var work;
    if (opts.expand === false) {
      collectThreads(document, col, startView === 'files' && !urlFilePath());
      work = Promise.resolve();
    } else if (startView === 'files') {
      report('Overview', null);
      work = goToTab('overview', opts.tabTimeoutMs).then(function (ok) {
        if (!ok) {
          console.warn('[PR feedback] Could not open the Overview tab — continuing on the Files tab.');
          return null;
        }
        return sweepTab('overview', col, state, report).then(function () { overviewRead = true; });
      }).then(function () {
        report('files', null);
        return goToTab('files', opts.tabTimeoutMs);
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
      var missing = view === 'files' ? unrenderedThreadCount(document, col) : 0;
      if (missing) {
        console.warn('[PR feedback] ' + missing + ' thread(s) are listed in the file tree but were not found.');
      }
      var threads = collectedThreads(col, includeResolved);
      return {
        markdown: renderMarkdown(threads, {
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

  // Async: collect, then copy + download the Markdown. Returns a Promise.
  function extractPRFeedback(includeResolved, opts) {
    return collectPRFeedback(includeResolved, opts).then(function (res) {
      console.log(res.markdown);
      copyToClipboard(res.markdown);
      downloadMd(res.markdown, includeResolved);
      console.log('%cExtracted ' + res.count +
        (includeResolved ? ' thread(s) (all statuses).' : ' unresolved thread(s).'),
        'font-weight:bold;color:#2196f3');
      return res;
    });
  }

  // ---- UI: split button in the PR header -----------------------------------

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

  // Export state lives outside the button: switching tabs can re-render the
  // PR header, which re-creates the button mid-export.
  var EXPORT_LABEL = 'Export feedback';
  var exportBusy = false;

  function setMainLabel(text) {
    var el = document.querySelector('#pr-feedback-export .bolt-split-button-main .bolt-button-text');
    if (el) el.textContent = text;
  }

  // Tooltip shown on the main button until cleared (null).
  function setButtonNote(text) {
    var container = document.getElementById('pr-feedback-export');
    if (!container) return;
    if (text) container.setAttribute('data-note', text);
    else container.removeAttribute('data-note');
    syncButtonState();
  }

  function icon(name, size) {
    return '<span class="fluent-icons-enabled"><span aria-hidden="true" class="left-icon ' +
      'flex-noshrink fabric-icon ms-Icon--' + name + ' ' + (size || 'medium') + '"></span></span>';
  }

  function installSplitButton() {
    if (typeof document === 'undefined') return false;
    if (document.getElementById('pr-feedback-export')) return true; // already added

    var header = document.querySelector('.repos-pr-header');
    if (!header) return false;
    var voteBtn = header.querySelector('.repos-pr-header-vote-button');
    var titleRow = header.querySelector('.repos-pr-title-row');
    var row = voteBtn ? voteBtn.parentNode : (titleRow ? titleRow.parentNode : null);
    if (!row) return false;

    injectStyles();

    var container = document.createElement('div');
    container.id = 'pr-feedback-export';
    container.className = 'bolt-split-button flex-stretch inline-flex-row';

    var main = document.createElement('button');
    main.type = 'button';
    main.className = 'bolt-split-button-main bolt-button enabled bolt-focus-treatment';
    main.setAttribute('role', 'button');
    main.title = 'Download unresolved PR feedback as Markdown';
    main.innerHTML = icon('Download') + '<span class="bolt-button-text body-m">' +
      (exportBusy ? 'Scanning…' : EXPORT_LABEL) + '</span>';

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
      'bolt-icon-button enabled icon-only bolt-focus-treatment';
    toggle.innerHTML = icon('ChevronDownMed', 'small');
    toggleWrap.appendChild(toggle);

    var menu = document.createElement('div');
    menu.id = 'pr-feedback-menu';
    menu.setAttribute('role', 'menu');
    menu.hidden = true;

    var itemUnresolved = document.createElement('button');
    itemUnresolved.type = 'button';
    itemUnresolved.className = 'pr-fx-menu-item';
    itemUnresolved.setAttribute('role', 'menuitem');
    itemUnresolved.innerHTML = 'Export unresolved only' +
      '<span class="pr-fx-menu-sub">Active / Pending threads</span>';

    var itemAll = document.createElement('button');
    itemAll.type = 'button';
    itemAll.className = 'pr-fx-menu-item';
    itemAll.setAttribute('role', 'menuitem');
    itemAll.innerHTML = 'Export all feedback' +
      '<span class="pr-fx-menu-sub">Incl. Resolved, Closed, Fixed, Won’t Fix</span>';

    menu.appendChild(itemUnresolved);
    menu.appendChild(itemAll);

    container.appendChild(main);
    container.appendChild(divider);
    container.appendChild(toggleWrap);
    container.appendChild(menu);

    function openMenu() { menu.hidden = false; toggle.setAttribute('aria-expanded', 'true'); }
    function closeMenu() { menu.hidden = true; toggle.setAttribute('aria-expanded', 'false'); }

    function run(includeResolved) {
      closeMenu();
      if (!prView()) return; // inactive on tabs without review threads
      if (exportBusy) return;
      exportBusy = true;
      var holdMs = 2500;
      setMainLabel('Scanning…');
      extractPRFeedback(includeResolved, {
        onProgress: function (f, stage) {
          setMainLabel('Scanning ' + (stage || '') + '…' +
            (f == null ? '' : ' ' + Math.round(f * 100) + '%'));
        }
      }).then(function (res) {
        if (res.missing) {
          // Some threads could not be found — say so on the button.
          setMainLabel('Exported ' + res.count + ' ⚠');
          setButtonNote(res.missing + ' more thread(s) listed in the file tree were not found — ' +
            (res.overviewRead ? 'set the Overview feed filter to "Show everything"'
                              : 'export from the Overview tab to include every thread'));
          holdMs = 8000;
        } else {
          setMainLabel('Exported ' + res.count + ' ✓');
        }
      }, function (e) {
        console.error('PR feedback extraction failed:', e);
        setMainLabel('Export failed');
      }).then(function () {
        exportBusy = false;
        setTimeout(function () {
          if (exportBusy) return;               // a new export is running
          setMainLabel(EXPORT_LABEL);
          setButtonNote(null);
        }, holdMs);
      });
    }

    main.addEventListener('click', function () { run(false); });
    itemUnresolved.addEventListener('click', function () { run(false); });
    itemAll.addEventListener('click', function () { run(true); });
    toggle.addEventListener('click', function (e) {
      e.stopPropagation();
      if (menu.hidden) openMenu(); else closeMenu();
    });
    document.addEventListener('click', function (e) {
      if (!container.contains(e.target)) closeMenu();
    });

    if (voteBtn) row.insertBefore(container, voteBtn);
    else row.appendChild(container);
    return true;
  }

  // ---- auto-detect + keep the button present across SPA navigations --------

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

  function isFilesView() {
    return prView() === 'files';
  }

  function syncButtonState() {
    var container = document.getElementById('pr-feedback-export');
    if (!container) return;
    var on = !!prView();
    var main = container.querySelector('.bolt-split-button-main');
    var toggle = container.querySelector('.bolt-split-button-option');
    [main, toggle].forEach(function (b) {
      if (!b) return;
      b.disabled = !on;
      b.classList.toggle('enabled', on);
      b.classList.toggle('disabled', !on);
      b.setAttribute('aria-disabled', String(!on));
    });
    if (main) main.title = container.getAttribute('data-note') || (on
      ? 'Download PR feedback as Markdown'
      : 'Open the Overview or Files tab to export');
  }

  function ensureButton() {
    if (!isPrPage()) return;
    installSplitButton();
    syncButtonState();
  }

  // Expose for headless testing.
  if (typeof globalThis !== 'undefined') {
    globalThis.buildPRFeedbackMarkdown = buildMarkdown;
    globalThis.installPRFeedbackButton = installSplitButton;
    globalThis.extractPRFeedback = extractPRFeedback;
    globalThis.expandAllPRDiscussions = expandAllDiscussions;
  }
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = {
      buildMarkdown: buildMarkdown,
      collectPRFeedback: collectPRFeedback,
      htmlToMarkdown: htmlToMarkdown,
      installSplitButton: installSplitButton,
      expandAllDiscussions: expandAllDiscussions,
      isFilesView: isFilesView,
      prView: prView,
      singleFilePath: singleFilePath,
      syncButtonState: syncButtonState
    };
  }

  var noAuto = typeof globalThis !== 'undefined' && globalThis.__PR_EXTRACT_NO_AUTORUN;
  if (!noAuto && typeof document !== 'undefined' && typeof window !== 'undefined' &&
      typeof MutationObserver !== 'undefined') {
    ensureButton();
    // Azure DevOps is a SPA: the header re-renders on navigation. A debounced
    // observer re-adds the button whenever it goes missing.
    var scheduled = false;
    var observer = new MutationObserver(function () {
      if (scheduled) return;
      scheduled = true;
      setTimeout(function () { scheduled = false; ensureButton(); }, 300);
    });
    observer.observe(document.documentElement, { childList: true, subtree: true });
  }
})();
