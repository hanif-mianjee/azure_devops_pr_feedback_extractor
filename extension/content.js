/*
 * PR Feedback to Markdown — content script entry point
 * ----------------------------------------------------
 * Loaded after core.js and one platform adapter (azure-devops.js on Azure
 * DevOps, github.js on GitHub — see manifest.json). On a pull request page it
 * injects an "Export feedback" split button into the PR header:
 *   - main button  → download UNRESOLVED feedback as Markdown
 *   - dropdown ▾   → "Export all" (incl. resolved / closed threads)
 *
 * Each export contains, per thread: file path, line number/range, the
 * highlighted code (with +/- diff markers), code suggestions, the original
 * comment, and all replies — with authors and timestamps, code blocks kept
 * verbatim. The result is copied to the clipboard AND downloaded as .md.
 *
 * This file only holds what every platform shares: the button's behaviour,
 * the export entry points and the SPA observer. Where to put the button, how
 * it looks and how threads are found come from the platform adapter.
 */
(function (root) {
  'use strict';

  var PRFX = root.PRFeedback = root.PRFeedback || {};
  var core = PRFX.core;
  var current = PRFX.current;

  function platform() { return current ? current() : null; }

  function prView() {
    var p = platform();
    return p ? p.prView() : null;
  }

  function isFilesView() {
    return prView() === 'files';
  }

  function isPrPage() {
    var p = platform();
    return !!(p && p.isPrPage());
  }

  // Async: gather every thread (the platform's flow), build the Markdown.
  // Resolves to { markdown, count, missing, overviewRead }.
  function collectPRFeedback(includeResolved, opts) {
    var p = platform();
    if (!p) return Promise.reject(new Error('Not a supported pull request page'));
    return p.collect(includeResolved, opts);
  }

  // Async: collect, then copy + download the Markdown. Returns a Promise.
  function extractPRFeedback(includeResolved, opts) {
    return collectPRFeedback(includeResolved, opts).then(function (res) {
      console.log(res.markdown);
      core.copyToClipboard(res.markdown);
      core.downloadMd(res.markdown, includeResolved);
      console.log('%cExtracted ' + res.count +
        (includeResolved ? ' thread(s) (all statuses).' : ' unresolved thread(s).'),
        'font-weight:bold;color:#2196f3');
      return res;
    });
  }

  // Console helper: expand collapsed threads currently in the DOM.
  function expandAllDiscussions() {
    var p = platform();
    return p && p.expandAll ? p.expandAll() : Promise.resolve(0);
  }

  function singleFilePath() {
    var p = platform();
    return p && p.singleFilePath ? p.singleFilePath() : '';
  }

  // ---- UI: split button in the PR header -----------------------------------

  // Export state lives outside the button: switching tabs can re-render the
  // PR header, which re-creates the button mid-export.
  var EXPORT_LABEL = 'Export feedback';
  var exportBusy = false;

  function setMainLabel(text) {
    var el = document.querySelector('#pr-feedback-export .pr-fx-label');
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

  function menuItem(label, sub) {
    var item = document.createElement('button');
    item.type = 'button';
    item.className = 'pr-fx-menu-item';
    item.setAttribute('role', 'menuitem');
    item.innerHTML = label + '<span class="pr-fx-menu-sub">' + sub + '</span>';
    return item;
  }

  // Put the button where the platform wants it: in the PR header, or — on
  // platforms that allow it, while no header is found — floating on the page.
  // A floating button moves into the header as soon as the header renders.
  function placeButton(p, container) {
    var mp = p.button.mountPoint();
    if (mp) {
      if (container.getAttribute('data-floating') && p.button.dock) p.button.dock(container);
      container.removeAttribute('data-floating');
      mp.parent.insertBefore(container, mp.before || null);
      return true;
    }
    if (!p.button.float || !document.body) return false;
    p.button.float(container);
    container.setAttribute('data-floating', 'true');
    document.body.appendChild(container);
    return true;
  }

  function installSplitButton() {
    if (typeof document === 'undefined') return false;
    var p = platform();
    if (!p) return false;
    var existing = document.getElementById('pr-feedback-export');
    if (existing) {
      if (existing.getAttribute('data-floating') && p.button.mountPoint()) placeButton(p, existing);
      return true; // already added
    }
    if (!p.button.mountPoint() && !p.button.float) return false;

    var b = p.button.create(exportBusy ? 'Scanning…' : EXPORT_LABEL);
    var container = b.container, main = b.main, toggle = b.toggle, menu = b.menu;

    var itemUnresolved = menuItem('Export unresolved only', p.text.menuUnresolved);
    var itemAll = menuItem('Export all feedback', p.text.menuAll);
    menu.appendChild(itemUnresolved);
    menu.appendChild(itemAll);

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
          setButtonNote(p.text.missingButtonNote(res.missing, res.overviewRead));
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

    return placeButton(p, container);
  }

  function syncButtonState() {
    var container = document.getElementById('pr-feedback-export');
    if (!container) return;
    var on = !!prView();
    var p = platform();
    var main = container.querySelector('.pr-fx-main');
    var toggle = container.querySelector('.pr-fx-toggle');
    [main, toggle].forEach(function (b) {
      if (!b) return;
      b.disabled = !on;
      b.classList.toggle('enabled', on);
      b.classList.toggle('disabled', !on);
      b.setAttribute('aria-disabled', String(!on));
    });
    if (main) main.title = container.getAttribute('data-note') || (on
      ? 'Download PR feedback as Markdown'
      : (p ? p.text.disabledTitle : ''));
  }

  // ---- auto-detect + keep the button present across SPA navigations --------

  function ensureButton() {
    if (!isPrPage()) {
      // Left the PR in-app: a floating button has no header to vanish with.
      var stale = document.querySelector('#pr-feedback-export[data-floating]');
      if (stale) stale.parentNode.removeChild(stale);
      return;
    }
    installSplitButton();
    syncButtonState();
  }

  // Expose for headless testing / the console.
  if (typeof globalThis !== 'undefined') {
    globalThis.buildPRFeedbackMarkdown = core.buildMarkdown;
    globalThis.installPRFeedbackButton = installSplitButton;
    globalThis.extractPRFeedback = extractPRFeedback;
    globalThis.expandAllPRDiscussions = expandAllDiscussions;
  }
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = {
      buildMarkdown: core.buildMarkdown,
      collectPRFeedback: collectPRFeedback,
      htmlToMarkdown: core.htmlToMarkdown,
      installSplitButton: installSplitButton,
      ensureButton: ensureButton,
      expandAllDiscussions: expandAllDiscussions,
      isFilesView: isFilesView,
      prView: prView,
      singleFilePath: singleFilePath,
      syncButtonState: syncButtonState,
      platform: platform
    };
  }

  var noAuto = typeof globalThis !== 'undefined' && globalThis.__PR_EXTRACT_NO_AUTORUN;
  if (!noAuto && typeof document !== 'undefined' && typeof window !== 'undefined' &&
      typeof MutationObserver !== 'undefined') {
    ensureButton();
    // Both hosts are SPAs: the header re-renders on navigation. A debounced
    // observer re-adds the button whenever it goes missing.
    var scheduled = false;
    var observer = new MutationObserver(function () {
      if (scheduled) return;
      scheduled = true;
      setTimeout(function () { scheduled = false; ensureButton(); }, 300);
    });
    observer.observe(document.documentElement, { childList: true, subtree: true });
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
