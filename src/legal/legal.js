// The terms (/terms) and the privacy policy (/privacy): static pages outside the app, each in
// English and in Italian, one <article data-lang> for each. Without this script both show,
// English first, and the switch's links jump to either (#en, #it). With it, one shows:
// `?lang=it` or `?lang=en`, else the language picked in the app (localStorage `aotm:lang`), else
// the browser's (Italian in an Italian browser, English otherwise), as the app does
// (src/app/i18n/i18n.ts). The app's light/dark choice (`aotm:theme`) is followed too.
// A plain script: these pages load nothing else.
(function () {
  function saved(key) {
    try { return localStorage.getItem(key) || ''; } catch (e) { return ''; }
  }
  var theme = saved('aotm:theme');
  if (theme === 'light' || theme === 'dark') document.documentElement.setAttribute('data-theme', theme);

  var q = /[?&]lang=(en|it)(&|$)/.exec(location.search);
  var pick = saved('aotm:lang');
  var lang = q ? q[1] : (pick === 'en' || pick === 'it') ? pick : 'en';
  if (!q && pick !== 'en' && pick !== 'it') {
    var prefs = navigator.languages && navigator.languages.length ? navigator.languages : [navigator.language || ''];
    for (var p = 0; p < prefs.length; p++) {
      var base = String(prefs[p] || '').toLowerCase().split('-')[0];
      if (base === 'it' || base === 'en') { lang = base; break; }
    }
  }
  var arts = document.querySelectorAll('article[data-lang]');
  for (var i = 0; i < arts.length; i++) {
    var on = arts[i].getAttribute('data-lang') === lang;
    arts[i].hidden = !on;
    if (on && arts[i].getAttribute('data-title')) document.title = arts[i].getAttribute('data-title');
  }
  document.documentElement.lang = lang;
  var links = document.querySelectorAll('[data-switch]');
  for (var j = 0; j < links.length; j++) {
    var l = links[j];
    if (l.getAttribute('data-switch') === lang) l.setAttribute('aria-current', 'true');
    else l.removeAttribute('aria-current');
  }
  var says = document.querySelectorAll('[data-say-' + lang + ']');
  for (var k = 0; k < says.length; k++) says[k].textContent = says[k].getAttribute('data-say-' + lang);
  // A link to a section in the other language (/privacy#en-scribe, in an Italian browser): the
  // same section in this one.
  function follow() {
    var h = /^#(en|it)-([a-z0-9-]+)$/.exec(location.hash);
    if (h && h[1] !== lang) {
      var to = document.getElementById(lang + '-' + h[2]);
      if (to) { history.replaceState(null, '', '#' + to.id); to.scrollIntoView(); }
    }
  }
  follow();
  window.addEventListener('hashchange', follow);
})();
