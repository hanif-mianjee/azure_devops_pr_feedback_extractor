// Welcome page behaviour (external file — MV3 blocks inline scripts).
(function () {
  var params = new URLSearchParams(location.search);
  var reason = params.get('reason');
  var version = params.get('v') || '';

  document.querySelectorAll('[data-version]').forEach(function (el) {
    el.textContent = version ? 'v' + version : '';
  });

  // One-line "what's new" shown after an update, keyed by major.minor. Add an
  // entry per release; versions without one show the generic refresher.
  var WHATS_NEW = {
    '2.0': 'New: GitHub support — export review feedback from github.com and GitHub Enterprise ' +
           '(*.ghe.com) pull requests, on the Conversation or Files changed tab.',
    '1.2': 'New: export from the Overview tab, every collapsed file opens automatically, ' +
           'comments hidden between diff hunks are found, and PR-level comments are included.'
  };

  var title = document.getElementById('hero-title');
  var sub = document.getElementById('hero-sub');
  if (reason === 'update') {
    var news = WHATS_NEW[version.split('.').slice(0, 2).join('.')];
    if (title) title.textContent = 'Updated & ready';
    if (sub) sub.textContent = news ||
      'Thanks for keeping the extension up to date. Here’s a quick refresher on how to use it.';
  } else {
    if (title) title.textContent = 'You’re all set';
    if (sub) sub.textContent = 'Export every Azure DevOps or GitHub PR review comment to agent-ready Markdown — in one click.';
  }
})();
