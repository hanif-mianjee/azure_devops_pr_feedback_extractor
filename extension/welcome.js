// Welcome page behaviour (external file — MV3 blocks inline scripts).
(function () {
  var params = new URLSearchParams(location.search);
  var reason = params.get('reason');
  var version = params.get('v') || '';

  document.querySelectorAll('[data-version]').forEach(function (el) {
    el.textContent = version ? 'v' + version : '';
  });

  var title = document.getElementById('hero-title');
  var sub = document.getElementById('hero-sub');
  if (reason === 'update') {
    if (title) title.textContent = 'Updated & ready';
    if (sub) sub.textContent = 'Thanks for keeping the extension up to date. Here’s a quick refresher on how to use it.';
  } else {
    if (title) title.textContent = 'You’re all set';
    if (sub) sub.textContent = 'Export every Azure DevOps PR review comment to agent-ready Markdown — in one click.';
  }
})();
