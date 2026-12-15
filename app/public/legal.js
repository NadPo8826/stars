// Terms, privacy and support pages: each holds English and Hebrew, and shows one. `?lang=he` or `?lang=en` picks it
// (the app passes its own language); otherwise the browser's language decides.
(function () {
  var q = new URLSearchParams(location.search).get('lang');
  var lang = q === 'he' || q === 'en' ? q : (/^(he|iw)/i.test(navigator.language || '') ? 'he' : 'en');
  var page = /terms\.html/.test(location.pathname) ? 'terms' : /support\.html/.test(location.pathname) ? 'support' : /delete-data\.html/.test(location.pathname) ? 'deleteData' : 'privacy';
  var words = {
    en: { other: 'עברית', terms: 'Terms of use', privacy: 'Privacy policy', title: { terms: 'Starloom – Terms of use', privacy: 'Starloom – Privacy policy', support: 'Starloom – Support', deleteData: 'Starloom – Delete your data' } },
    he: { other: 'English', terms: 'תנאי שימוש', privacy: 'מדיניות פרטיות', title: { terms: 'Starloom – תנאי שימוש', privacy: 'Starloom – מדיניות פרטיות', support: 'Starloom – תמיכה', deleteData: 'Starloom – מחיקת המידע שלכם' } }
  };
  function show(l) {
    lang = l;
    document.querySelectorAll('main').forEach(function (m) { m.hidden = m.lang !== l; });
    document.documentElement.lang = l; document.documentElement.dir = l === 'he' ? 'rtl' : 'ltr';
    document.title = words[l].title[page];
    document.getElementById('switch').textContent = words[l].other;
    var other = document.getElementById('other'), to = page === 'privacy' ? 'terms' : 'privacy';
    other.textContent = words[l][to]; other.href = to + '.html?lang=' + l;
  }
  document.getElementById('switch').addEventListener('click', function () {
    var l = lang === 'he' ? 'en' : 'he';
    history.replaceState(null, '', location.pathname + '?lang=' + l + location.hash); show(l);
  });
  show(lang);
  // Both languages carry the same section ids with a language suffix, so a link to "#naming" lands in the shown one.
  if (location.hash) { var el = document.getElementById(location.hash.slice(1) + '-' + lang); if (el) el.scrollIntoView(); }
})();
