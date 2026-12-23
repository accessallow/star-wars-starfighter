(function () {
  'use strict';
  var PROGRESS_KEY = 'swsf-learn-progress-v1';
  var THEME_KEY = 'swsf-learn-theme';
  var root = document.documentElement;
  // window.Academy (theme(), onTheme(), css()) is defined in <head> so inline page scripts can use it immediately
  var themeListeners = window.Academy._listeners;

  // ---------- theme ----------
  function currentTheme() {
    if (root.dataset.theme) return root.dataset.theme;
    return window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }
  function setTheme(t) {
    root.dataset.theme = t;
    try { localStorage.setItem(THEME_KEY, t); } catch (e) {}
    themeListeners.forEach(function (cb) { try { cb(t); } catch (e) {} });
  }
  document.querySelector('.theme-toggle').addEventListener('click', function () {
    setTheme(currentTheme() === 'dark' ? 'light' : 'dark');
  });
  if (window.matchMedia) {
    matchMedia('(prefers-color-scheme: dark)').addEventListener('change', function () {
      if (!root.dataset.theme) themeListeners.forEach(function (cb) { cb(currentTheme()); });
    });
  }

  // ---------- sidebar (small screens) ----------
  var sbBtn = document.querySelector('.sb-toggle');
  sbBtn.addEventListener('click', function () {
    var open = document.body.classList.toggle('sb-open');
    sbBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
  });
  document.querySelector('.sidebar').addEventListener('click', function (e) {
    if (e.target.closest('a')) document.body.classList.remove('sb-open');
  });

  // ---------- progress ----------
  function loadProgress() {
    try { return JSON.parse(localStorage.getItem(PROGRESS_KEY)) || {}; } catch (e) { return {}; }
  }
  function saveProgress(p) {
    try { localStorage.setItem(PROGRESS_KEY, JSON.stringify(p)); } catch (e) {}
    renderProgress();
  }
  function renderProgress() {
    var p = loadProgress();
    var n = 0;
    Object.keys(p).forEach(function (k) { if (p[k]) n++; });
    var pill = document.querySelector('.pp-n');
    if (pill) pill.textContent = n;
    document.querySelectorAll('.sidebar a[data-slug]').forEach(function (a) {
      a.classList.toggle('done', !!p[a.dataset.slug]);
    });
    document.querySelectorAll('input[data-progress]').forEach(function (cb) {
      cb.checked = !!p[cb.dataset.progress];
      var card = cb.closest('.lesson-card');
      if (card) card.classList.toggle('done', cb.checked);
    });
    document.querySelectorAll('.mark-complete').forEach(function (b) {
      var done = !!p[b.dataset.slug];
      b.classList.toggle('done', done);
      b.textContent = done ? '✓ Completed (click to undo)' : 'Mark this page complete';
    });
  }
  document.addEventListener('change', function (e) {
    var cb = e.target.closest('input[data-progress]');
    if (!cb) return;
    var p = loadProgress();
    p[cb.dataset.progress] = cb.checked;
    saveProgress(p);
  });
  document.addEventListener('click', function (e) {
    var b = e.target.closest('.mark-complete');
    if (!b) return;
    var p = loadProgress();
    p[b.dataset.slug] = !p[b.dataset.slug];
    saveProgress(p);
  });
  var resetBtn = document.getElementById('reset-progress');
  if (resetBtn) resetBtn.addEventListener('click', function () {
    if (confirm('Clear all progress ticks?')) saveProgress({});
  });
  renderProgress();

  // ---------- copy buttons ----------
  document.addEventListener('click', function (e) {
    var btn = e.target.closest('.copy');
    if (!btn) return;
    var fig = btn.closest('.codeblock');
    var text = Array.prototype.map.call(fig.querySelectorAll('.line:not(.more) .src'), function (s) { return s.textContent; }).join('\n');
    var done = function () { btn.textContent = 'Copied'; setTimeout(function () { btn.textContent = 'Copy'; }, 1200); };
    if (navigator.clipboard) navigator.clipboard.writeText(text).then(done, function () {});
    else { var ta = document.createElement('textarea'); ta.value = text; document.body.appendChild(ta); ta.select(); document.execCommand('copy'); ta.remove(); done(); }
  });

  // ---------- line badges: hover/click highlights the referenced line ----------
  function linesFor(el) {
    return document.querySelectorAll('.codeblock .line[data-file="' + el.dataset.file + '"][data-n="' + el.dataset.n + '"]');
  }
  document.addEventListener('mouseover', function (e) {
    var b = e.target.closest('.lnref, a.ref');
    if (b) linesFor(b).forEach(function (l) { l.classList.add('flash'); });
  });
  document.addEventListener('mouseout', function (e) {
    var b = e.target.closest('.lnref, a.ref');
    if (b) linesFor(b).forEach(function (l) { l.classList.remove('flash'); });
  });
  document.addEventListener('click', function (e) {
    var b = e.target.closest('.lnref');
    if (!b) return;
    var l = linesFor(b)[0];
    if (l) l.scrollIntoView({ behavior: 'smooth', block: 'center' });
  });

  // ---------- quizzes ----------
  document.querySelectorAll('.quiz-q').forEach(function (q, qi) {
    var correct = parseInt(q.dataset.correct, 10);
    var items = q.querySelectorAll('.choices > li');
    items.forEach(function (li, i) {
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.innerHTML = '<b>' + String.fromCharCode(65 + i) + '.</b> ' + li.innerHTML;
      li.innerHTML = '';
      li.appendChild(btn);
      btn.addEventListener('click', function () {
        if (q.classList.contains('answered')) return;
        q.classList.add('answered');
        q.dataset.result = i === correct ? 'right' : 'wrong';
        btn.classList.add(i === correct ? 'correct' : 'wrong');
        items[correct].querySelector('button').classList.add('correct');
        q.querySelectorAll('.choices button').forEach(function (b) { b.disabled = true; });
        updateScore(q.closest('.quiz'));
      });
    });
  });
  function updateScore(section) {
    if (!section) return;
    var qs = section.querySelectorAll('.quiz-q');
    var answered = section.querySelectorAll('.quiz-q.answered');
    var right = section.querySelectorAll('.quiz-q[data-result="right"]');
    var out = section.querySelector('.quiz-score');
    if (out) out.textContent = answered.length ? 'Score: ' + right.length + ' / ' + qs.length + (answered.length < qs.length ? ' (' + (qs.length - answered.length) + ' to go)' : '') : '';
    if (answered.length === qs.length && out && !section.querySelector('.reset')) {
      var r = document.createElement('button');
      r.className = 'reset';
      r.type = 'button';
      r.textContent = 'Try again';
      r.addEventListener('click', function () {
        section.querySelectorAll('.quiz-q').forEach(function (q) {
          q.classList.remove('answered');
          delete q.dataset.result;
          q.querySelectorAll('.choices button').forEach(function (b) { b.disabled = false; b.classList.remove('correct', 'wrong'); });
        });
        r.remove();
        out.textContent = '';
      });
      out.after(r);
    }
  }

  // ---------- live three.js demos ----------
  var THREE_URL = 'https://cdn.jsdelivr.net/npm/three@0.187.0/build/three.module.js';
  var ADDONS_URL = 'https://cdn.jsdelivr.net/npm/three@0.187.0/examples/jsm/';
  document.querySelectorAll('.demo').forEach(function (demo, di) {
    var src = demo.querySelector('textarea.demo-code');
    if (!src) return;
    var original = src.value.replace(/^\n/, '');
    src.value = original;
    var title = demo.dataset.title || 'Live demo';
    var height = parseInt(demo.dataset.height || '320', 10);
    var bar = document.createElement('div');
    bar.className = 'demo-bar';
    bar.innerHTML = '<span class="demo-title">▶ ' + title + '</span><span class="spacer"></span><span class="demo-note">Edit the code, then Run</span>';
    var run = document.createElement('button'); run.type = 'button'; run.textContent = 'Run ▶';
    var reset = document.createElement('button'); reset.type = 'button'; reset.textContent = 'Reset';
    bar.appendChild(run); bar.appendChild(reset);
    var body = document.createElement('div'); body.className = 'demo-body';
    var frame = document.createElement('iframe');
    frame.title = title;
    frame.setAttribute('sandbox', 'allow-scripts');
    frame.style.height = height + 'px';
    src.style.height = height + 'px';
    var errBox = document.createElement('div'); errBox.className = 'demo-err';
    src.parentNode.insertBefore(body, src);
    body.appendChild(src); body.appendChild(frame);
    demo.insertBefore(bar, body);
    demo.appendChild(errBox);
    src.addEventListener('keydown', function (e) {
      if (e.key === 'Tab') { e.preventDefault(); var s = src.selectionStart; src.setRangeText('  ', s, src.selectionEnd, 'end'); }
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); go(); }
    });
    var id = 'demo' + di;
    function go() {
      errBox.classList.remove('show');
      var code = src.value.replace(/<\/script/gi, '<\\/script');
      frame.srcdoc = '<!doctype html><html><head><meta charset="utf-8"><style>html,body{margin:0;height:100%;overflow:hidden;background:#05070d;color:#cfe3ff;font:13px system-ui}</style>' +
        '<script type="importmap">{"imports":{"three":"' + THREE_URL + '","three/addons/":"' + ADDONS_URL + '"}}<\/script>' +
        '<script>function __r(m){parent.postMessage({demo:"' + id + '",error:String(m)},"*")}window.addEventListener("error",function(e){__r(e.message||"Script error (check the CDN / your internet connection)")});window.addEventListener("unhandledrejection",function(e){__r(e.reason&&e.reason.message||e.reason)});<\/script>' +
        '</head><body><script type="module">\n' + code + '\n<\/script></body></html>';
    }
    window.addEventListener('message', function (e) {
      if (e.data && e.data.demo === id && e.data.error) { errBox.textContent = '⚠ ' + e.data.error; errBox.classList.add('show'); }
    });
    run.addEventListener('click', go);
    reset.addEventListener('click', function () { src.value = original; go(); });
    // run when scrolled into view (saves work for pages with many demos)
    if ('IntersectionObserver' in window) {
      var io = new IntersectionObserver(function (entries) {
        entries.forEach(function (en) { if (en.isIntersecting) { go(); io.disconnect(); } });
      }, { rootMargin: '200px' });
      io.observe(demo);
    } else go();
  });

  // ---------- glossary filter ----------
  var gf = document.getElementById('gfilter');
  if (gf) gf.addEventListener('input', function () {
    var q = gf.value.trim().toLowerCase();
    document.querySelectorAll('.gentry').forEach(function (g) { g.style.display = !q || g.textContent.toLowerCase().indexOf(q) >= 0 ? '' : 'none'; });
    document.querySelectorAll('h3.letter').forEach(function (h) { h.style.display = q ? 'none' : ''; });
  });
})();
