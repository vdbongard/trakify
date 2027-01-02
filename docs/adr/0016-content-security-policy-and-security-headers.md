# Content Security Policy and browser security headers

Firebase Hosting serves a catch-all `"source": "**"` rule in `firebase.json` that attaches an enforced `Content-Security-Policy`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, and `X-Frame-Options: DENY` to all documents and static assets.

## Policy choices

- **Script execution (`script-src`)**: Allows `'self'`, `https://www.googletagmanager.com` (dynamically loaded by `@firebase/analytics` in production via `src/firebase-analytics.ts`), and the exact SHA-256 hash `'sha256-LMY6wYoFV9I4wWzxaq1N/dTpl4iurQktw706UCHK3vM='` of Angular/Beasties' `DEFERRED_MEDIA_SCRIPT` inline `<script>` emitted in production `index.html` to promote the deferred critical-CSS stylesheet from `media="print"` to `media="all"`. `'unsafe-inline'`, `'unsafe-eval'`, and wildcard `*` script sources are disallowed. If a future `@angular/build` / `beasties` upgrade changes that inline snippet, update the hash in `firebase.json` and `src/firebase-hosting.spec.ts`.
- **Zod JIT disabled (`@core/http/zod`)**: Zod v4 probes `new Function('')` during schema initialization unless `config({ jitless: true })` runs first; even when caught, Chromium emits a `securitypolicyviolation` under a CSP without `'unsafe-eval'`. All code imports Zod through `src/app/core/http/zod.ts` (`@core/http/zod`), enforced by ESLint `no-restricted-imports`, so `jitless: true` always executes before any schema is constructed.
- **Styles (`style-src`)**: Allows `'self'`, `'unsafe-inline'`, and `https://fonts.googleapis.com`. `'unsafe-inline'` is required without SSR/per-request nonces because Angular emulated component styles, Angular Material/CDK runtime inline styles, PhotoSwipe transforms, `addCss()`, and Angular's inlined critical CSS all inject inline styles.
- **Fonts (`font-src`)**: Allows `'self'` and `https://fonts.gstatic.com` for Roboto `.woff2` files.
- **Images (`img-src`)**: Allows `'self'`, `https://image.tmdb.org` (TMDB posters, stills, backdrops, and network logos), `https://*.google-analytics.com`, and `https://www.googletagmanager.com` (GA4 fallback pixel beacons). Neither the app nor PhotoSwipe uses `data:` or `blob:` image URIs at runtime.
- **Network & Service Worker fetches (`connect-src`)**: Because `ngsw-worker.js` is served under `"**"` and intercepts subresource requests via `scope.fetch()`, `connect-src` must cover both app API calls (`https://api.trakt.tv`, `https://api.themoviedb.org`, Firebase Installations/Config, and GA4 regional collection endpoints) and external subresources intercepted by the service worker (`https://image.tmdb.org`, `https://fonts.googleapis.com`, `https://fonts.gstatic.com`, `https://www.googletagmanager.com`).
- **Frames (`frame-src`)**: Restricted to `https://www.youtube.com` and `https://www.youtube-nocookie.com` for `VideoDialogComponent` trailers.
- **Hardening directives**: `default-src 'self'`, `base-uri 'self'`, `object-src 'none'`, `frame-ancestors 'none'`, `form-action 'self'`, `worker-src 'self'`, and `manifest-src 'self'`.

## Verification

- `src/firebase-hosting.spec.ts` parses `firebase.json` via the same matcher (`e2e/firebase-headers.mjs`) used by `e2e/serve.mjs`, asserting required security headers, directive allowlists, and rejection of unsafe script directives.
- `e2e/serve.mjs` applies `firebase.json` headers on every E2E response so the full Playwright suite and `e2e/csp.spec.ts` run under the enforced policy.
