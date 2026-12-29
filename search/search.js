/* Site search. Static and client-side: /search/index.json (built by
   scripts/site/build.py) is fetched the first time someone searches, and matching
   runs in the page. Nothing typed here leaves the browser.

   Why not a tokenising engine: Chinese has no spaces, so an engine finds only the
   words its segmenter happened to cut. The whole index is a few hundred KB of text,
   small enough to scan by substring on every keystroke, which finds any run of
   characters. When a Chinese run is not on the site verbatim (日语发音课), the
   two-character pairs in it are matched instead and ranked by how many were found. */
(function () {
  'use strict';
  var LIMIT = 30, PER_PAGE = 3;
  var UI = {
    zh: { ph: '搜索文章、雷达、课程、游戏…', close: '关闭', label: '站内搜索', loading: '正在载入索引…',
          fail: '索引没有载入成功，检查网络后再试一次。', none: '没有找到「%s」。换个更短的词试试。',
          n: '%n 条结果', more: '结果较多，显示最相关的 %n 条', keys: '↑ ↓ 选择 · Enter 打开 · Esc 关闭', page: '在搜索页打开' },
    en: { ph: 'Search articles, radar, lessons, games…', close: 'Close', label: 'Site search', loading: 'Loading the index…',
          fail: 'The index did not load. Check your connection and try again.', none: 'Nothing found for “%s”. Try a shorter word.',
          n: '%n results', n1: '1 result', more: 'Many matches; showing the %n most relevant', keys: '↑ ↓ to move · Enter to open · Esc to close', page: 'Open the search page' }
  };

  // An English page gets an English interface, and a page with a language toggle says
  // which language it is in. The rest are Chinese only; there the interface follows the
  // choice remembered from a page that has the toggle.
  function lang() {
    if (document.documentElement.lang === 'en') return 'en';
    if (document.getElementById('langToggle')) return 'zh';
    try { return localStorage.getItem('lang') === 'en' ? 'en' : 'zh'; } catch (e) { return 'zh'; }
  }

  /* ---- matching ---------------------------------------------------------- */
  // One output character per input character, so a position in the folded text is a
  // position in the original: lower case, full-width → half-width, katakana → hiragana.
  function fold(s) {
    var out = '';
    for (var i = 0; i < s.length; i++) {
      var c = s.charCodeAt(i);
      if (c >= 0x41 && c <= 0x5a) c += 32;
      else if (c >= 0xff01 && c <= 0xff5e) { c -= 0xfee0; if (c >= 0x41 && c <= 0x5a) c += 32; }
      else if (c >= 0x30a1 && c <= 0x30f6) c -= 0x60;
      else if (c === 0x3000 || c === 0xa0) c = 32;
      else if (c === 0x2019 || c === 0x2018) c = 39;
      else if (c === 0x2011) c = 45;
      else if (c > 0x7f) { var l = s[i].toLowerCase(); if (l.length === 1) c = l.charCodeAt(0); }
      out += String.fromCharCode(c);
    }
    return out;
  }
  var CJK = '\\u3040-\\u30ff\\u3400-\\u4dbf\\u4e00-\\u9fff\\u3005';
  var TOKEN = new RegExp('[' + CJK + ']+|[^\\s' + CJK + '!-#%&()*,/:;?@\\[-\\]{|}\\u3000-\\u303f\\u2010-\\u2027·]+', 'g');
  var IS_CJK = new RegExp('^[' + CJK + ']');
  var WORD = /[a-z0-9\u00c0-\u024f]/;

  function parse(q) {
    var seen = {};
    return (fold(q).match(TOKEN) || []).map(function (t) {
      return IS_CJK.test(t) ? t : t.replace(/^[.'\-_]+|[.'\-_]+$/g, '');
    }).filter(function (t) { return t && !seen[t] && (seen[t] = 1); }).slice(0, 8).map(function (t) {
      var term = { t: t, cjk: IS_CJK.test(t), alt: [] };
      if (term.cjk && t.length > 2) for (var i = 0; i < t.length - 1; i++) term.alt.push(t.substr(i, 2));
      // "games" also finds "game"; the other direction is already a prefix match
      if (!term.cjk && t.length > 3 && /[^s]s$/.test(t)) term.stem = t.slice(0, -1);
      return term;
    });
  }

  // 0 = absent; 1 = present; less for a hit in the middle of a Latin word ("ai" in "main")
  function has(text, t, cjk) {
    var i = text.indexOf(t);
    if (i < 0) return 0;
    if (cjk) return 1;
    for (; i >= 0; i = text.indexOf(t, i + 1)) {
      if (i === 0 || !WORD.test(text[i - 1])) return WORD.test(text[i + t.length] || '') ? 0.8 : 1;
    }
    return t.length < 3 ? 0 : 0.15;
  }
  function field(r, t, cjk) {
    return Math.max(12 * has(r.fp, t, cjk), 8 * has(r.fh, t, cjk), 3 * has(r.fx, t, cjk), 2 * has(r.fk, t, cjk));
  }
  function score(r, term) {
    var s = field(r, term.t, term.cjk);
    if (!s && term.stem) s = 0.8 * field(r, term.stem, false);
    if (!s && term.alt.length) {
      var hit = 0, sum = 0;
      term.alt.forEach(function (b) { var v = field(r, b, true); if (v) { hit++; sum += v; } });
      if (hit * 2 >= term.alt.length) s = 0.5 * sum / term.alt.length * hit / term.alt.length;
    }
    return s;
  }

  function search(index, q) {
    var terms = parse(q);
    if (!terms.length) return { terms: terms, hits: [], total: 0 };
    var whole = fold(q).trim(), all = [], some = [];
    index.forEach(function (r) {
      var sum = 0, n = 0;
      terms.forEach(function (t) { var s = score(r, t); if (s) { n++; sum += s; } });
      if (!n) return;
      if (terms.length > 1 && (r.fp.indexOf(whole) >= 0 || r.fh.indexOf(whole) >= 0 || r.fx.indexOf(whole) >= 0)) sum += 6;
      if (r.lead) sum += 1.5;
      (n === terms.length ? all : some).push({ r: r, s: sum * n });
    });
    var pool = all.length ? all : some, per = {};
    pool.sort(function (a, b) { return b.s - a.s || a.r.i - b.r.i; });
    pool = pool.filter(function (h) { return h.r.card || (per[h.r.p.u] = (per[h.r.p.u] || 0) + 1) <= PER_PAGE; });
    return { terms: terms, hits: pool.slice(0, LIMIT).map(function (h) { return h.r; }), total: pool.length };
  }

  var loading;
  function load() {
    if (!loading) {
      loading = fetch('/search/index.json').then(function (res) {
        if (!res.ok) throw new Error(res.status);
        return res.json();
      }).then(function (d) {
        return d.records.map(function (r, i) {
          var p = d.pages[r.p];
          return { i: i, p: p, kind: d.kinds[p.k], a: r.a || '', h: r.h || '', he: r.he, x: r.x, xe: r.xe, card: !!r.c, lead: !r.h,
                   fp: r.c ? '' : fold(p.t + ' ' + (p.te || '') + ' ' + (p.kw || '')), fk: fold(d.kinds[p.k].join(' ')), fh: fold((r.h || '') + ' ' + (r.he || '')), fx: fold(r.x + ' ' + (r.xe || '')) };
        });
      });
      loading.catch(function () { loading = null; });   // let the next keystroke retry
    }
    return loading;
  }

  /* ---- rendering --------------------------------------------------------- */
  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }
  function spans(text, terms) {
    var f = fold(text), out = [];
    function add(t, cjk) {
      for (var i = f.indexOf(t); i >= 0; i = f.indexOf(t, i + t.length)) {
        if (cjk || t.length > 2 || i === 0 || !WORD.test(f[i - 1])) out.push([i, i + t.length]);
      }
    }
    terms.forEach(function (t) {
      var n = out.length;
      add(t.t, t.cjk);
      if (out.length === n && t.stem) add(t.stem, false);
      if (out.length === n) t.alt.forEach(function (b) { add(b, true); });
    });
    out.sort(function (a, b) { return a[0] - b[0] || b[1] - a[1]; });
    return out.reduce(function (m, s) {
      var last = m[m.length - 1];
      if (last && s[0] <= last[1]) last[1] = Math.max(last[1], s[1]); else m.push(s.slice());
      return m;
    }, []);
  }
  function mark(node, text, terms) {
    var at = 0;
    spans(text, terms).forEach(function (s) {
      node.appendChild(document.createTextNode(text.slice(at, s[0])));
      node.appendChild(el('mark', '', text.slice(s[0], s[1])));
      at = s[1];
    });
    node.appendChild(document.createTextNode(text.slice(at)));
    return node;
  }
  function snippet(text, terms) {
    var hit = spans(text, terms)[0], wide = IS_CJK.test(text.replace(/[^\u3040-\u9fffa-zA-Z]/g, '')) ? 96 : 170;
    var from = hit ? Math.max(0, hit[0] - Math.round(wide / 4)) : 0;
    if (from > 0 && WORD.test(fold(text[from - 1]))) { var sp = text.indexOf(' ', from); if (sp > 0 && sp < hit[0]) from = sp + 1; }
    var to = Math.min(text.length, from + wide);
    return (from ? '…' : '') + text.slice(from, to).trim() + (to < text.length ? '…' : '');
  }
  function row(r, terms, en) {
    var a = el('a', 'sx-hit');
    a.href = r.p.u + r.a;
    var title = (en && r.p.te) || r.p.t, head = (en && r.he) || r.h;
    var t = el('div', 'sx-t');
    t.appendChild(el('span', 'sx-k', en ? r.kind[1] : r.kind[0]));
    t.appendChild(mark(el('span'), r.card ? head : title, terms));
    a.appendChild(t);
    if (head && !r.card) a.appendChild(mark(el('div', 'sx-h'), head, terms));
    // show the English text when there is one, unless only the Chinese text matched
    var x = en && r.xe && (spans(r.xe, terms).length || !spans(r.x, terms).length) ? r.xe
          : (r.xe && !spans(r.x, terms).length && spans(r.xe, terms).length ? r.xe : r.x);
    if (x) a.appendChild(mark(el('div', 'sx-x'), snippet(x, terms), terms));
    var li = el('li');
    li.appendChild(a);
    return li;
  }

  /* One search box: input + status line + result list. `onquery` is for ?q= sync. */
  function attach(root, onquery) {
    var input = root.querySelector('.sx-input'), status = root.querySelector('.sx-status'), list = root.querySelector('.sx-list');
    var composing = false, turn = 0;

    function run() {
      var q = input.value.trim(), my = ++turn, en = lang() === 'en', ui = UI[en ? 'en' : 'zh'];
      if (onquery) onquery(q);
      if (!q) { list.textContent = ''; status.textContent = ''; return; }
      if (!loading) status.textContent = ui.loading;
      load().then(function (index) {
        if (my !== turn) return;
        var res = search(index, q);
        list.textContent = '';
        res.hits.forEach(function (r) { list.appendChild(row(r, res.terms, en)); });
        var n = res.hits.length;
        status.textContent = !n ? ui.none.replace('%s', function () { return q; })
          : res.total > n ? ui.more.replace('%n', n) : (n === 1 && ui.n1) || ui.n.replace('%n', n);
      }, function () { if (my === turn) { list.textContent = ''; status.textContent = ui.fail; } });
    }
    // An input method sends its unfinished pinyin as input events; wait for the word.
    input.addEventListener('compositionstart', function () { composing = true; });
    input.addEventListener('compositionend', function () { composing = false; run(); });
    input.addEventListener('input', function () { if (!composing) run(); });
    input.addEventListener('focus', function () { load().catch(function () {}); });

    root.addEventListener('keydown', function (e) {
      if (e.isComposing || e.keyCode === 229) return;
      var hits = Array.prototype.slice.call(list.querySelectorAll('.sx-hit')), at = hits.indexOf(document.activeElement);
      if (e.key === 'ArrowDown' && hits.length) { e.preventDefault(); hits[Math.min(at + 1, hits.length - 1)].focus(); }
      else if (e.key === 'ArrowUp' && at >= 0) { e.preventDefault(); (at ? hits[at - 1] : input).focus(); }
      else if (e.key === 'Enter' && e.target === input) { e.preventDefault(); if (hits[0]) hits[0].click(); }
    });
    return { input: input, run: run };
  }

  /* ---- the dialog, and /search/ itself ------------------------------------ */
  var ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.8-3.8"/></svg>';
  var dialog, box, pageBox;

  function build() {
    dialog = el('dialog', 'sx-dialog');
    dialog.innerHTML = '<div class="sx-bar">' + ICON + '<input class="sx-input" type="search" autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="go">' +
      '<button type="button" class="sx-close"></button></div><div class="sx-body"><p class="sx-status" role="status"></p><ul class="sx-list"></ul></div>' +
      '<div class="sx-foot"><span class="sx-keys"></span><a href="/search/"></a></div>';
    document.body.appendChild(dialog);
    box = attach(dialog, function (q) { dialog.querySelector('.sx-foot a').href = '/search/' + (q ? '?q=' + encodeURIComponent(q) : ''); });
    // page shortcuts (flash cards use space and 1–4) must not fire while searching
    dialog.addEventListener('keydown', function (e) {
      e.stopPropagation();
      // some browsers spend the first Esc on clearing a search field
      if (e.key === 'Escape' && !e.isComposing && e.keyCode !== 229) { e.preventDefault(); dialog.close(); }
    });
    dialog.addEventListener('click', function (e) {
      // the dialog box is filled edge to edge by its children, so a click on the
      // element itself is a click on the backdrop; a chosen result closes it too,
      // since a result on this same page only scrolls
      if (e.target === dialog || e.target.closest('.sx-close') || (e.target.closest('.sx-hit') && !(e.metaKey || e.ctrlKey || e.shiftKey))) dialog.close();
    });
  }
  function open() {
    if (pageBox) { pageBox.input.focus(); pageBox.input.select(); return; }
    if (!dialog) build();
    var en = lang() === 'en', ui = UI[en ? 'en' : 'zh'];
    dialog.lang = en ? 'en' : 'zh-CN';
    dialog.setAttribute('aria-label', ui.label);
    box.input.placeholder = ui.ph;
    box.input.setAttribute('aria-label', ui.label);
    dialog.querySelector('.sx-close').textContent = ui.close;
    dialog.querySelector('.sx-keys').textContent = ui.keys;
    dialog.querySelector('.sx-foot a').textContent = ui.page;
    if (!dialog.open) dialog.showModal();
    box.input.focus();
    box.input.select();
    box.run();
  }

  // The toggle changes <html lang>; the button's name and /search/ follow it.
  var onlang = [function () {
    var name = lang() === 'en' ? 'Search' : '搜索';
    document.querySelectorAll('.sx-btn').forEach(function (b) { b.setAttribute('aria-label', name); b.title = name + ' ( / )'; });
  }];
  new MutationObserver(function () { onlang.forEach(function (f) { f(); }); }).observe(document.documentElement, { attributes: true, attributeFilter: ['lang'] });
  onlang[0]();

  var root = document.getElementById('searchPage');
  if (root) {
    pageBox = attach(root, function (q) {
      var u = new URL(location.href);
      if (q) u.searchParams.set('q', q); else u.searchParams.delete('q');
      if (u.href !== location.href) history.replaceState(null, '', u);
    });
    var texts = function () {
      var ui = UI[lang()];
      pageBox.input.placeholder = ui.ph;
      pageBox.input.setAttribute('aria-label', ui.label);
    };
    pageBox.input.value = new URLSearchParams(location.search).get('q') || '';
    texts();
    pageBox.run();
    onlang.push(function () { texts(); pageBox.run(); });
    if (matchMedia('(hover: hover)').matches) pageBox.input.focus();   // no surprise keyboard on phones
  }

  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('.sx-btn');
    if (!b || e.metaKey || e.ctrlKey || e.shiftKey || e.button) return;   // still a link: new tab works
    e.preventDefault();
    open();
  });
  document.addEventListener('keydown', function (e) {
    if (e.isComposing || e.defaultPrevented) return;
    var k = (e.metaKey || e.ctrlKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'k';
    var slash = e.key === '/' && !e.metaKey && !e.ctrlKey && !e.altKey;
    var t = e.target;
    if (slash && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
    if ((k || slash) && !document.querySelector('dialog[open]:not(.sx-dialog)')) { e.preventDefault(); open(); }
  });
})();
