/*
 * Azure DevOps PR Feedback → Markdown extractor
 * ----------------------------------------------
 * Paste this whole file into the browser DevTools console while on the
 * Pull Request "Files" view (with all files expanded so their threads are
 * rendered). It scrapes every unresolved review thread and produces a single
 * Markdown document containing, per thread:
 *   - exact file path
 *   - line number / range
 *   - the highlighted code (with +/- diff markers and line numbers)
 *   - the original comment, code suggestions, and all replies (author + date)
 *   - code blocks preserved verbatim
 *
 * The result is copied to your clipboard AND downloaded as a .md file, and
 * also logged to the console.
 *
 * Note: the diff view virtualizes the DOM, so only files/threads that are
 * currently rendered (expanded and on/near screen) can be captured.
 */
(function () {
  'use strict';

  // Thread states considered "done" — these threads are skipped.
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
        // indent wrapped lines under the bullet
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
          // Any <code> reached here is inline (pre short-circuits above).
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

  function filePathFor(thread) {
    var card = thread.closest('.repos-summary-header');
    if (!card) return '';
    var btn = card.querySelector('button.bolt-card-expand-button');
    if (btn && btn.getAttribute('aria-label')) {
      return btn.getAttribute('aria-label').trim();
    }
    var pathEl = card.querySelector('.body-s.secondary-text.text-ellipsis');
    return pathEl ? pathEl.textContent.trim() : '';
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

    var start = Math.min.apply(null, nums);
    var end = Math.max.apply(null, nums);
    return { startLine: start, endLine: end, lines: lines };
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
    var status = threadStatus(thread);
    if (status && RESOLVED_RE.test(status)) return null;   // skip resolved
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

  function buildMarkdown(doc) {
    doc = doc || (typeof document !== 'undefined' ? document : null);
    if (!doc) throw new Error('No document available');

    var threadEls = Array.prototype.slice
      .call(doc.querySelectorAll('div.repos-discussion-thread'))
      .filter(function (t) { return t.querySelector('.repos-comment-viewer'); });

    var seen = {};
    var threads = [];
    threadEls.forEach(function (el) {
      var data = extractThread(el);
      if (!data) return;                             // resolved / filtered
      var key = data.threadId ||
        (data.filePath + '#' + (data.highlight ? data.highlight.startLine : '?'));
      if (seen[key]) return;
      seen[key] = true;
      threads.push(data);
    });

    var prTitle = '';
    if (typeof location !== 'undefined') {
      var m = (location.pathname || '').match(/pullrequest\/(\d+)/i);
      if (m) prTitle = ' (PR !' + m[1] + ')';
    }

    var header = '# PR Feedback' + prTitle + ' — ' + threads.length +
      ' unresolved thread' + (threads.length === 1 ? '' : 's') + '\n';

    if (!threads.length) {
      return header + '\n_No unresolved threads found in the rendered DOM. ' +
        'Make sure you are on the Files view with all files/threads expanded._\n';
    }
    return header + '\n' + threads.map(threadSection).join('\n\n---\n\n') + '\n';
  }

  // ---- delivery (browser only) ---------------------------------------------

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

  function downloadMd(text) {
    var id = 'export';
    if (typeof location !== 'undefined') {
      var m = (location.pathname || '').match(/pullrequest\/(\d+)/i);
      if (m) id = m[1];
    }
    var blob = new Blob([text], { type: 'text/markdown;charset=utf-8' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = 'pr-feedback-' + id + '.md';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
    console.log('%c✔ Downloaded pr-feedback-' + id + '.md', 'color:#4caf50');
  }

  function extractPRFeedback() {
    var md = buildMarkdown();
    console.log(md);
    var count = (md.match(/\n## /g) || []).length;
    copyToClipboard(md);
    downloadMd(md);
    console.log('%cExtracted ' + count + ' unresolved thread(s).',
      'font-weight:bold;color:#2196f3');
    return { markdown: md, count: count };
  }

  // Inject an "Export feedback" button into the PR header command row.
  function installExportButton() {
    if (typeof document === 'undefined') return false;
    if (document.getElementById('pr-feedback-export-btn')) return true; // already added

    var header = document.querySelector('.repos-pr-header');
    if (!header) return false;
    var voteBtn = header.querySelector('.repos-pr-header-vote-button');
    var titleRow = header.querySelector('.repos-pr-title-row');
    var row = voteBtn ? voteBtn.parentNode : (titleRow ? titleRow.parentNode : null);
    if (!row) return false;

    var wrap = document.createElement('div');
    wrap.className = 'inline-flex-row';

    var btn = document.createElement('button');
    btn.id = 'pr-feedback-export-btn';
    btn.type = 'button';
    btn.className = 'bolt-button enabled bolt-focus-treatment';
    btn.setAttribute('role', 'button');
    btn.title = 'Export unresolved PR feedback as Markdown';
    btn.innerHTML =
      '<span class="fluent-icons-enabled"><span aria-hidden="true" ' +
      'class="left-icon flex-noshrink fabric-icon ms-Icon--Download medium"></span></span>' +
      '<span class="bolt-button-text body-m">Export feedback</span>';

    var labelEl = btn.querySelector('.bolt-button-text');
    btn.addEventListener('click', function () {
      var original = labelEl.textContent;
      try {
        var res = extractPRFeedback();
        labelEl.textContent = 'Exported ' + res.count + ' ✓';
      } catch (e) {
        console.error('PR feedback extraction failed:', e);
        labelEl.textContent = 'Export failed';
      }
      setTimeout(function () { labelEl.textContent = original; }, 2500);
    });

    wrap.appendChild(btn);
    if (voteBtn) row.insertBefore(wrap, voteBtn);
    else row.appendChild(wrap);
    return true;
  }

  // Expose for headless testing and manual re-runs.
  if (typeof globalThis !== 'undefined') {
    globalThis.extractPRFeedback = extractPRFeedback;
    globalThis.buildPRFeedbackMarkdown = buildMarkdown;
    globalThis.installPRFeedbackButton = installExportButton;
  }
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = {
      buildMarkdown: buildMarkdown,
      htmlToMarkdown: htmlToMarkdown,
      installExportButton: installExportButton
    };
  }

  // On paste (browser), add the button to the PR header. If the header isn't
  // present, fall back to a one-off export so pasting still does something.
  var noAuto = typeof globalThis !== 'undefined' && globalThis.__PR_EXTRACT_NO_AUTORUN;
  if (!noAuto && typeof document !== 'undefined' && typeof window !== 'undefined' &&
      document.querySelector) {
    if (installExportButton()) {
      console.log('%c✔ "Export feedback" button added to the PR header — ' +
        'open the Files view (all files expanded) and click it to download the Markdown.',
        'color:#4caf50;font-weight:bold');
    } else {
      console.warn('PR header not found — running a one-off export instead.');
      try { extractPRFeedback(); }
      catch (e) { console.error('PR feedback extraction failed:', e); }
    }
  }
})();
