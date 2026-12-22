(function () {
  try {
    if (!('trakifyQueryCachePrefetch' in window) && window.indexedDB) {
      // Keep in sync with QUERY_CACHE_DB_NAME/VERSION/STORE_NAME/KEY in src/app/shared/constants.ts.
      var dbName = 'trakify-query-cache';
      var storeName = 'cache';
      var key = 'queryClient';
      var cachePromise = new Promise(function (resolve) {
        var settled = false;
        var finish = function (result) {
          if (settled) return;
          settled = true;
          resolve(result);
        };
        var request;
        try {
          request = window.indexedDB.open(dbName, 1);
        } catch (_) {
          finish({ hit: false });
          return;
        }
        request.onupgradeneeded = function () {
          var db = request.result;
          if (!db.objectStoreNames.contains(storeName)) {
            db.createObjectStore(storeName);
          }
        };
        request.onsuccess = function () {
          var db = request.result;
          if (settled) {
            db.close();
            return;
          }
          try {
            var transaction = db.transaction(storeName, 'readonly');
            var store = transaction.objectStore(storeName);
            var getRequest = store.get(key);
            var value;
            getRequest.onsuccess = function () {
              value = getRequest.result;
            };
            getRequest.onerror = function () {
              db.close();
              finish({ hit: false });
            };
            transaction.oncomplete = function () {
              db.close();
              finish({ hit: true, value: value });
            };
            transaction.onerror = function () {
              db.close();
              finish({ hit: false });
            };
            transaction.onabort = function () {
              db.close();
              finish({ hit: false });
            };
          } catch (_) {
            db.close();
            finish({ hit: false });
          }
        };
        request.onerror = function () {
          finish({ hit: false });
        };
        request.onblocked = function () {
          finish({ hit: false });
        };
      });
      window.trakifyQueryCachePrefetch = {
        dbName: dbName,
        storeName: storeName,
        key: key,
        promise: cachePromise,
      };
    }
  } catch (_) {
    // Ignore IndexedDB prefetch errors and let QueryPersistenceService read normally.
  }

  try {
    if ('trakifyWeeklyShowsPrefetch' in window) return;
    var path = window.location.pathname;
    if (path !== '/' && path !== '/shows') return;
    if (window.localStorage && window.localStorage.getItem('access_token')) return;
    var searchParams = new URLSearchParams(window.location.search);
    if (searchParams.get('q')) return;
    var slug = searchParams.get('slug');
    if (slug && slug !== 'watched') return;
    var url = 'https://api.trakt.tv/shows/watched/weekly?page=1&limit=20';
    var promise = fetch(url, {
      headers: {
        'trakt-api-version': '2',
        'trakt-api-key': '85ac87a505a1a8f62d1e4284ea630f0632459afcd0a9e5c9244ad4674e90140e',
      },
    })
      .then(function (response) {
        return response.ok ? response.json() : undefined;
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
