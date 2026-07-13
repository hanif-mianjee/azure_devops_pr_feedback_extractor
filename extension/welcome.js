// Welcome page behaviour (external file — MV3 blocks inline scripts).
(function () {
  var root = document.documentElement;
  root.classList.add('js'); // progressive-enhancement guard

  // Night mode: apply saved preference, wire the toggle.
  try { var saved = localStorage.getItem('adops-theme'); if (saved) root.setAttribute('data-theme', saved); } catch (e) {}
  var toggle = document.getElementById('themeToggle');
  if (toggle) toggle.addEventListener('click', function () {
    var cur = root.getAttribute('data-theme');
    var sysDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
    var next = (cur || (sysDark ? 'dark' : 'light')) === 'dark' ? 'light' : 'dark';
    root.setAttribute('data-theme', next);
    try { localStorage.setItem('adops-theme', next); } catch (e) {}
  });

  var params = new URLSearchParams(location.search);
  var reason = params.get('reason');
  var version = params.get('v') || '';

  document.querySelectorAll('[data-version]').forEach(function (el) {
    el.textContent = version ? 'v' + version : '';
  });

  var title = document.getElementById('hero-title');
  var sub = document.getElementById('hero-sub');
  if (reason === 'update') {
    document.body.classList.add('is-update');
    if (title) title.textContent = 'Updated — and better than ever';
    if (sub) sub.textContent = 'Thanks for keeping the extension up to date. Here’s a quick refresher.';
  } else {
    if (title) title.textContent = 'You’re all set 🎉';
    if (sub) sub.textContent = 'Export every Azure DevOps PR review comment to Markdown — in one click.';
  }

  // Scroll-reveal
  if ('IntersectionObserver' in window) {
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (en.isIntersecting) { en.target.classList.add('in'); io.unobserve(en.target); }
      });
    }, { threshold: 0.14 });
    document.querySelectorAll('.reveal').forEach(function (el) { io.observe(el); });
  } else {
    document.querySelectorAll('.reveal').forEach(function (el) { el.classList.add('in'); });
  }
})();
