import firebaseConfig from '../firebase.json';
import {
  compileFirebaseHeaderRules,
  mergeHeaders,
  resolveFirebaseHeaders,
} from '../e2e/firebase-headers.mjs';

// SHA-256 of Angular/Beasties' DEFERRED_MEDIA_SCRIPT inline snippet emitted in
// production index.html to activate the deferred critical-CSS stylesheet (ADR 0016).
const BEASTIES_DEFERRED_MEDIA_SCRIPT_HASH = "'sha256-LMY6wYoFV9I4wWzxaq1N/dTpl4iurQktw706UCHK3vM='";

const compiledHeaderRules = compileFirebaseHeaderRules(firebaseConfig.hosting.headers);

function resolveHeaders(pathname: string): Map<string, string> {
  const resolved = resolveFirebaseHeaders(pathname, compiledHeaderRules);
  return new Map(Object.entries(resolved).map(([key, value]) => [key.toLowerCase(), value]));
}

function parseCsp(csp: string): Map<string, string[]> {
  const directives = new Map<string, string[]>();
  for (const part of csp.split(';')) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    const [name, ...values] = trimmed.split(/\s+/);
    if (name) {
      directives.set(name.toLowerCase(), values);
    }
  }
  return directives;
}

describe('firebase.json Hosting Cache-Control headers', () => {
  const hashedBundles = [
    '/main-VADTFFQU.js',
    '/styles-NCWNJNQU.css',
    '/chunk-CJqAkQS1.js',
    '/chunk-B1lYlF-4.js',
    '/chunk-C-jMiVh2.js',
    '/chunk-j9F8_v5y.js',
    '/polyfills-ABCD1234.js',
  ];

  it.each(hashedBundles)(
    'serves esbuild content-hashed bundle %s with 1-year immutable Cache-Control',
    (pathname) => {
      expect(resolveHeaders(pathname).get('cache-control')).toBe(
        'public, max-age=31536000, immutable',
      );
    },
  );

  it.each(['/index.html', '/ngsw-worker.js', '/ngsw.json'])(
    'serves entrypoint or service worker control file %s with no-cache and never immutable',
    (pathname) => {
      const cacheControl = resolveHeaders(pathname).get('cache-control');
      expect(cacheControl).toBe('no-cache');
      expect(cacheControl).not.toContain('immutable');
    },
  );

  it.each(['/manifest.webmanifest', '/robots.txt', '/main.js', '/styles.css'])(
    'never marks unhashed asset or entrypoint %s as immutable',
    (pathname) => {
      const cacheControl = resolveHeaders(pathname).get('cache-control') ?? '';
      expect(cacheControl).not.toContain('immutable');
    },
  );

  it.each([
    '/logo-T.svg',
    '/favicon/favicon-32x32.png',
    '/favicon/favicon.ico',
    '/manifest/icon-maskable-192x192.png',
  ])(
    'serves static branding/favicon asset %s with a multi-day non-immutable cache lifetime',
    (pathname) => {
      const cacheControl = resolveHeaders(pathname).get('cache-control') ?? '';
      expect(cacheControl).toContain('public');
      expect(cacheControl).toMatch(/max-age=\d+/);
      expect(cacheControl).not.toContain('immutable');
      const maxAgeSeconds = Number(cacheControl.match(/max-age=(\d+)/)?.[1] ?? 0);
      expect(maxAgeSeconds).toBeGreaterThanOrEqual(7 * 24 * 60 * 60);
    },
  );

  it('serves /prefetch-shows.js with a multi-day non-immutable cache lifetime', () => {
    const cacheControl = resolveHeaders('/prefetch-shows.js').get('cache-control') ?? '';
    expect(cacheControl).toContain('public');
    expect(cacheControl).toMatch(/max-age=\d+/);
    expect(cacheControl).not.toContain('immutable');
    const maxAgeSeconds = Number(cacheControl.match(/max-age=(\d+)/)?.[1] ?? 0);
    expect(maxAgeSeconds).toBeGreaterThanOrEqual(7 * 24 * 60 * 60);
  });
});

describe('firebase.json Hosting security headers', () => {
  const routesAndAssets = [
    '/',
    '/index.html',
    '/shows/progress',
    '/shows/s/breaking-bad',
    '/main-VADTFFQU.js',
    '/styles-NCWNJNQU.css',
    '/logo-T.svg',
    '/ngsw-worker.js',
    '/robots.txt',
  ];

  it.each(routesAndAssets)('serves browser security headers on %s', (pathname) => {
    const headers = resolveHeaders(pathname);
    expect(headers.get('content-security-policy')).toBeTruthy();
    expect(headers.get('x-content-type-options')).toBe('nosniff');
    expect(headers.get('referrer-policy')).toBe('strict-origin-when-cross-origin');
    expect(headers.get('x-frame-options')).toBe('DENY');
  });

  it('enforces a hardened Content-Security-Policy with scoped origins and no unsafe script allowances', () => {
    const csp = resolveHeaders('/index.html').get('content-security-policy') ?? '';
    const directives = parseCsp(csp);

    expect(directives.get('default-src')).toEqual(["'self'"]);
    expect(directives.get('base-uri')).toEqual(["'self'"]);
    expect(directives.get('object-src')).toEqual(["'none'"]);
    expect(directives.get('frame-ancestors')).toEqual(["'none'"]);
    expect(directives.get('form-action')).toEqual(["'self'"]);
    expect(directives.get('worker-src')).toEqual(["'self'"]);
    expect(directives.get('manifest-src')).toEqual(["'self'"]);

    const scriptSrc = directives.get('script-src') ?? [];
    expect(scriptSrc).toEqual([
      "'self'",
      BEASTIES_DEFERRED_MEDIA_SCRIPT_HASH,
      'https://www.googletagmanager.com',
    ]);
    expect(scriptSrc).not.toContain("'unsafe-inline'");
    expect(scriptSrc).not.toContain("'unsafe-eval'");
    expect(scriptSrc.some((source) => source.includes('*'))).toBe(false);

    expect(directives.get('style-src')).toEqual([
      "'self'",
      "'unsafe-inline'",
      'https://fonts.googleapis.com',
    ]);
    expect(directives.get('font-src')).toEqual(["'self'", 'https://fonts.gstatic.com']);
    expect(directives.get('img-src')).toEqual([
      "'self'",
      'https://image.tmdb.org',
      'https://*.google-analytics.com',
      'https://www.googletagmanager.com',
    ]);
    expect(directives.get('connect-src')).toEqual([
      "'self'",
      'https://api.trakt.tv',
      'https://api.themoviedb.org',
      'https://image.tmdb.org',
      'https://fonts.googleapis.com',
      'https://fonts.gstatic.com',
      'https://www.googletagmanager.com',
      'https://firebaseinstallations.googleapis.com',
      'https://firebase.googleapis.com',
      'https://*.google-analytics.com',
      'https://*.analytics.google.com',
      'https://analytics.google.com',
    ]);
    expect(directives.get('frame-src')).toEqual([
      'https://www.youtube.com',
      'https://www.youtube-nocookie.com',
    ]);

    for (const values of directives.values()) {
      expect(values).not.toContain("'unsafe-eval'");
      expect(values).not.toContain('*');
    }
  });

  it('does not ignore .well-known assets during Firebase Hosting deploy', () => {
    expect(firebaseConfig.hosting.ignore).not.toContain('**/.*');
    expect(firebaseConfig.hosting.ignore).not.toContain('.well-known');
  });
});

describe('firebase header rule compiler', () => {
  it.each([
    ['/**foo', "Unsupported '**' glob placement"],
    ['/@(a|b', "Unclosed '@(' extglob"],
    ['/@(a|*)', "Unsupported nested glob syntax inside '@(...)'"],
    ['/shows/[a-z]', 'Unsupported glob metacharacter "["'],
  ])('rejects unsupported glob syntax %s', (source, message) => {
    expect(() => compileFirebaseHeaderRules([{ source, headers: [] }])).toThrow(message);
  });

  it('merges header maps case-insensitively with later entries taking precedence', () => {
    const merged = mergeHeaders(
      Object.fromEntries([
        ['Cache-Control', 'public, max-age=3600'],
        ['Content-Type', 'text/html'],
      ]),
      Object.fromEntries([['cache-control', 'no-cache']]),
    );
    expect(Object.entries(merged)).toEqual([
      ['cache-control', 'no-cache'],
      ['Content-Type', 'text/html'],
    ]);
  });
});
