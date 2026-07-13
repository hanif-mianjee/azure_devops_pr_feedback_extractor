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
 * Note: the diff view virtualizes the DOM, so only files/threads currently
 * rendered (files expanded, and — for resolved threads — "Show resolved
 * comments" enabled) can be captured.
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
  // Returns { marker: '+'/'-'/' ', num: <int|null>, text: <string> }.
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
    if (num === null) {
      var dm = content.getAttribute('data-mline');
      var doo = content.getAttribute('data-oline');
      if (dm || doo) num = parseInt(dm || doo, 10);
    }
    return { marker: marker, num: num, text: text };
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
  function urlFilePath() {
    if (typeof location === 'undefined') return '';
    var m = (location.search || '').match(/[?&]path=([^&]+)/);
    if (!m) return '';
    try { return decodeURIComponent(m[1]); } catch (e) { return m[1]; }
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

  function filePathFor(thread) {
    var card = thread.closest('.repos-summary-header');
    if (card) {
      var btn = card.querySelector('button.bolt-card-expand-button');
      if (btn && btn.getAttribute('aria-label')) return btn.getAttribute('aria-label').trim();
      var pathEl = card.querySelector('.body-s.secondary-text.text-ellipsis');
      if (pathEl) return pathEl.textContent.trim();
    }
    return singleFilePath();   // single-file (Monaco) view fallback
  }

  // Walk the diff rows preceding the discussion row to recover the selected
  // (highlighted) lines: each such row carries a "Commented N" screen-reader
  // marker in its line-number cell.
  function extractHighlight(thread) {
    var discussionRow = thread.closest('.repos-diff-contents-row');
    if (!discussionRow) return null;

    var rows = [];
    var row = discussionRow.previousElementSibling;
    while (row) {
      var sr = Array.prototype.slice
        .call(row.querySelectorAll('span.screen-reader-only'))
        .find(function (s) { return /^\s*Commented\s+\d+/.test(s.textContent); });
      if (!sr) break;
      rows.unshift({ row: row, commentedNum: parseInt(sr.textContent.match(/Commented\s+(\d+)/)[1], 10) });
      row = row.previousElementSibling;
    }
    if (!rows.length) return null;

    var lines = [];
    var nums = [];
    rows.forEach(function (entry) {
      var ln = readDiffRow(entry.row);
      if (!ln) ln = { marker: ' ', num: entry.commentedNum, text: '' };
      if (ln.num == null) ln.num = entry.commentedNum;
      nums.push(ln.num);
      lines.push(ln);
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

  function extractThread(thread, includeResolved) {
    var status = threadStatus(thread);
    if (!includeResolved && status && RESOLVED_RE.test(status)) return null;
    return {
      threadId: threadId(thread),
      status: status || 'Active',
      filePath: filePathFor(thread),
      highlight: extractHighlight(thread),
      comments: extractComments(thread)
    };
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

  function buildMarkdown(doc, opts) {
    doc = doc || (typeof document !== 'undefined' ? document : null);
    if (!doc) throw new Error('No document available');
    opts = opts || {};
    var includeResolved = !!opts.includeResolved;

    var threadEls = Array.prototype.slice
      .call(doc.querySelectorAll('div.repos-discussion-thread'))
      .filter(function (t) { return t.querySelector('.repos-comment-viewer'); });

    var seen = {};
    var threads = [];
    threadEls.forEach(function (el) {
      var data = extractThread(el, includeResolved);
      if (!data) return;
      var key = data.threadId ||
        (data.filePath + '#' + (data.highlight ? data.highlight.startLine : '?'));
      if (seen[key]) return;
      seen[key] = true;
      threads.push(data);
    });

    var id = prId();
    var title = '# PR Feedback' + (id ? ' (PR !' + id + ')' : '') + ' — ' + threads.length +
      (includeResolved ? ' thread' : ' unresolved thread') + (threads.length === 1 ? '' : 's') +
      (includeResolved ? ' (all statuses)' : '') + '\n';

    if (!threads.length) {
      return title + '\n_No' + (includeResolved ? '' : ' unresolved') +
        ' threads found in the rendered DOM. Open the Files view with all files ' +
        'expanded' + (includeResolved ? ' and "Show resolved comments" enabled' : '') +
        ', then try again._\n';
    }
    return title + '\n' + agentPreamble() + '\n\n---\n\n' +
      threads.map(threadSection).join('\n\n---\n\n') + '\n';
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

  // Collapsed discussion threads (including resolved ones) render only as an
  // avatar button: <button class="repos-editor-discussion-expand" ...>. Click
  // every one so its thread content renders into the DOM before we scrape it.
  // Clicking removes the button (replaced by the thread), so we loop until none
  // remain — expanding a thread can also reveal further collapsed ones.
  function expandAllDiscussions(maxRounds, waitMs) {
    maxRounds = maxRounds || 25;
    waitMs = waitMs || 200;
    var clicked = 0;
    function round(n) {
      var btns = Array.prototype.slice.call(
        document.querySelectorAll('button.repos-editor-discussion-expand'));
      if (!btns.length || n >= maxRounds) return Promise.resolve(clicked);
      btns.forEach(function (b) { try { b.click(); clicked++; } catch (e) {} });
      return delay(waitMs).then(function () { return round(n + 1); });
    }
    return round(0);
  }

  // Async: expand collapsed threads (so resolved feedback is captured), then
  // build + copy + download the Markdown. Returns a Promise.
  function extractPRFeedback(includeResolved, opts) {
    opts = opts || {};
    var expand = opts.expand !== false; // default on
    var pre = expand ? expandAllDiscussions() : Promise.resolve(0);
    return pre.then(function (expanded) {
      if (expanded) console.log('%cExpanded ' + expanded + ' collapsed thread(s).', 'color:#9c27b0');
      return expanded ? delay(300) : null;   // let the last render settle
    }).then(function () {
      var md = buildMarkdown(document, { includeResolved: includeResolved });
      console.log(md);
      var count = (md.match(/\n## /g) || []).length;
      copyToClipboard(md);
      downloadMd(md, includeResolved);
      console.log('%cExtracted ' + count +
        (includeResolved ? ' thread(s) (all statuses).' : ' unresolved thread(s).'),
        'font-weight:bold;color:#2196f3');
      return { markdown: md, count: count };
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
    main.innerHTML = icon('Download') + '<span class="bolt-button-text body-m">Export feedback</span>';
    var mainLabel = main.querySelector('.bolt-button-text');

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

    var busy = false;
    function run(includeResolved) {
      closeMenu();
      if (!isFilesView()) return; // inactive off the Files view
      if (busy) return;
      busy = true;
      var original = 'Export feedback';
      mainLabel.textContent = 'Expanding…';
      extractPRFeedback(includeResolved).then(function (res) {
        mainLabel.textContent = 'Exported ' + res.count + ' ✓';
      }, function (e) {
        console.error('PR feedback extraction failed:', e);
        mainLabel.textContent = 'Export failed';
      }).then(function () {
        busy = false;
        setTimeout(function () { mainLabel.textContent = original; }, 2500);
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

  // The button only works on the Files diff view (?_a=files); it is present but
  // disabled elsewhere (e.g. the Overview tab).
  function isFilesView() {
    if (typeof location === 'undefined') return false;
    return /[?&]_a=files\b/.test(location.search || '') ||
           /[?&]_a=files\b/.test(location.href || '');
  }

  function syncButtonState() {
    var container = document.getElementById('pr-feedback-export');
    if (!container) return;
    var on = isFilesView();
    var main = container.querySelector('.bolt-split-button-main');
    var toggle = container.querySelector('.bolt-split-button-option');
    [main, toggle].forEach(function (b) {
      if (!b) return;
      b.disabled = !on;
      b.classList.toggle('enabled', on);
      b.classList.toggle('disabled', !on);
      b.setAttribute('aria-disabled', String(!on));
    });
    if (main) main.title = on
      ? 'Download PR feedback as Markdown'
      : 'Open the Files tab to export (only active on ?_a=files)';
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
      htmlToMarkdown: htmlToMarkdown,
      installSplitButton: installSplitButton,
      expandAllDiscussions: expandAllDiscussions,
      isFilesView: isFilesView,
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
