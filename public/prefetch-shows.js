(function () {
  try {
    if ('trakifyWeeklyShowsPrefetch' in window) return;
    var path = window.location.pathname;
    if (path !== '/' && path !== '/shows') return;
    if (window.localStorage && window.localStorage.getItem('access_token')) return;
    var params = new URLSearchParams(window.location.search);
    if (params.get('q')) return;
    var slug = params.get('slug');
    if (slug && slug !== 'watched') return;
    var url = 'https://api.trakt.tv/shows/watched/weekly?page=1&limit=20';
    var promise = fetch(url, {
      headers: {
        'trakt-api-version': '2',
        'trakt-api-key': '85ac87a505a1a8f62d1e4284ea630f0632459afcd0a9e5c9244ad4674e90140e',
      },
    })
      .then(function (res) {
        return res.ok ? res.json() : undefined;
      })
      .catch(function () {
        return undefined;
      });
    window.trakifyWeeklyShowsPrefetch = {
      url: url,
      promise: promise,
      startedAt: Date.now(),
    };
  } catch (_) {
    // Ignore storage/fetch errors and let Angular HttpClient fetch normally.
  }
})();
