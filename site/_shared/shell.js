/* ============================================================================
   Editorial Paper - Shared Shell (Top Breadcrumb + Light/Dark Mode + Copy)
   Usage: <script src=".../_shared/shell.js" data-hub="../../index.html" data-crumb="Track / Page" defer></script>
   ============================================================================ */
(function () {
  const THEME_KEY = 'roadmaps_editorial_theme_v1';

  function applyTheme(mode) {
    document.documentElement.classList.toggle('dark', mode === 'dark');
    const btn = document.getElementById('ed-theme-toggle');
    if (btn) btn.textContent = mode === 'dark' ? 'Light mode' : 'Dark mode';
  }

  const saved = (() => {
    try {
      return localStorage.getItem(THEME_KEY) || 'light';
    } catch {
      return 'light';
    }
  })();
  applyTheme(saved);

  window.edToggleTheme = function () {
    const next = document.documentElement.classList.contains('dark') ? 'light' : 'dark';
    try {
      localStorage.setItem(THEME_KEY, next);
    } catch {}
    applyTheme(next);
  };

  window.edCopy = function (text, label) {
    const msg = label || 'Copied to clipboard';
    const done = () => window.edToast(msg);
    if (navigator.clipboard && window.isSecureContext) {
      navigator.clipboard.writeText(text).then(done).catch(() => fallback(text, done));
    } else {
      fallback(text, done);
    }
  };

  function fallback(text, done) {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.top = '-9999px';
    document.body.appendChild(ta);
    ta.select();
    try {
      document.execCommand('copy');
      done();
    } catch {
      window.edToast('Copy failed - copy manually');
    }
    document.body.removeChild(ta);
  }

  let toastTimer = null;
  window.edToast = function (msg) {
    let el = document.getElementById('ed-toast');
    if (!el) {
      el = document.createElement('div');
      el.id = 'ed-toast';
      el.className = 'ed-toast';
      document.body.appendChild(el);
    }
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), 1800);
  };

  window.addEventListener('DOMContentLoaded', () => {
    const script = document.querySelector('script[src*="_shared/shell.js"]');
    if (!script || script.dataset.noBar === 'true') return;
    if (document.querySelector('.ed-topbar')) return;

    const hubHref = script.dataset.hub || 'index.html';
    const parentHref = script.dataset.parent || '';
    const parentLabel = script.dataset.parentLabel || '';
    const crumb = script.dataset.crumb || document.title;

    const bar = document.createElement('div');
    bar.className = 'ed-topbar';
    bar.innerHTML = `
      <div class="ed-topbar-left">
        <a class="ed-crumb" href="${hubHref}">Roadmaps</a>
        ${parentHref && parentLabel ? `<span class="ed-sep">/</span><a class="ed-crumb" href="${parentHref}">${parentLabel}</a>` : ''}
        <span class="ed-sep">/</span>
        <span class="ed-current">${crumb}</span>
      </div>
      <div>
        <button id="ed-theme-toggle" type="button" class="ed-btn" onclick="window.edToggleTheme()">
          ${document.documentElement.classList.contains('dark') ? 'Light mode' : 'Dark mode'}
        </button>
      </div>
    `;
    document.body.prepend(bar);
  });
})();
