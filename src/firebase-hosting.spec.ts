import firebaseConfig from '../firebase.json';

interface HeaderEntry {
  key: string;
  value: string;
}

interface HeaderRule {
  source: string;
  headers: HeaderEntry[];
}

function escapeRegExp(literal: string): string {
  return literal.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// Translates the Firebase Hosting / Superstatic minimatch glob subset used in
// firebase.json (recursive `/**/`, `*`, flat `@(a|b)` extglobs, and glob-slasher
// leading-slash normalization) into a RegExp pattern string. Throws on
// unsupported glob metacharacters so future rules never silently diverge.
function globToRegExpPattern(glob: string): string {
  let pattern = '';
  let i = 0;

  while (i < glob.length) {
    if (glob.startsWith('/**/', i)) {
      pattern += '/(?:.*/)?';
      i += 4;
      continue;
    }

    if (glob.startsWith('**', i)) {
      throw new Error(`Unsupported '**' glob placement in "${glob}"`);
    }

    const ch = glob[i];

    if (ch === '@' && glob[i + 1] === '(') {
      const closeIndex = glob.indexOf(')', i + 2);
      if (closeIndex === -1) {
        throw new Error(`Unclosed '@(' extglob in "${glob}"`);
      }
      const alternatives = glob.slice(i + 2, closeIndex).split('|');
      if (alternatives.some((alt) => /[?*+@![\]{}()]/.test(alt))) {
        throw new Error(`Unsupported nested glob syntax inside '@(...)' in "${glob}"`);
      }
      pattern += `(?:${alternatives.map(escapeRegExp).join('|')})`;
      i = closeIndex + 1;
      continue;
    }

    if (ch === '*') {
      pattern += '[^/]*';
      i++;
      continue;
    }

    if ('?+![]{}()'.includes(ch)) {
      throw new Error(`Unsupported glob metacharacter "${ch}" in "${glob}"`);
    }

    pattern += escapeRegExp(ch);
    i++;
  }

  return pattern;
}

function matchesFirebaseRule(pathname: string, rule: HeaderRule): boolean {
  const normalizedSource = rule.source.startsWith('/') ? rule.source : `/${rule.source}`;
  return new RegExp(`^${globToRegExpPattern(normalizedSource)}$`).test(pathname);
}

function resolveHeaders(pathname: string): Map<string, string> {
  const resolved = new Map<string, string>();
  const rules = firebaseConfig.hosting.headers as HeaderRule[];

  for (const rule of rules) {
    if (matchesFirebaseRule(pathname, rule)) {
      for (const header of rule.headers) {
        resolved.set(header.key.toLowerCase(), header.value);
      }
    }
  }

  return resolved;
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
});
