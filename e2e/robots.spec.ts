import { expect, test } from '@playwright/test';

test.describe('robots.txt', () => {
  test('serves a valid plain-text robots.txt without SPA HTML fallback', async ({ request }) => {
    const response = await request.get('/robots.txt');

    expect(response.status()).toBe(200);
    expect(response.headers()['content-type']).toContain('text/plain');

    const body = await response.text();
    expect(body).not.toMatch(/<!doctype html>/i);
    expect(body).toContain('User-agent: *');
    expect(body).toContain('Allow: /');
    expect(body).toContain('Disallow: /redirect');
    expect(body).toContain('Disallow: /login');
  });

  test('serves a valid plain-text llms.txt without SPA HTML fallback', async ({ request }) => {
    const response = await request.get('/llms.txt');

    expect(response.status()).toBe(200);
    expect(response.headers()['content-type']).toContain('text/plain');

    const body = await response.text();
    expect(body).not.toMatch(/<!doctype html>/i);
    expect(body.length).toBeGreaterThanOrEqual(50);
    expect(body).toMatch(/^#\s+.+/m);
    expect(body).toMatch(/\[[^[\]\r\n]+\]\([^)\r\n]+\)/);
  });

  test('serves identical valid ARD manifests at both .well-known paths', async ({ request }) => {
    const [aiCatalog, ard] = await Promise.all([
      request.get('/.well-known/ai-catalog.json'),
      request.get('/.well-known/ard.json'),
    ]);

    for (const response of [aiCatalog, ard]) {
      expect(response.status()).toBe(200);
      expect(response.headers()['content-type']).toContain('application/json');
    }

    const [aiCatalogBody, ardBody] = await Promise.all([aiCatalog.text(), ard.text()]);
    expect(aiCatalogBody).toBe(ardBody);

    const manifest = JSON.parse(aiCatalogBody) as {
      specVersion?: string;
      host?: { displayName?: string };
      entries?: unknown[];
    };
    expect(typeof manifest.specVersion).toBe('string');
    expect(manifest.host?.displayName).toBe('Trakify');
    expect(Array.isArray(manifest.entries)).toBe(true);
  });

  test('keeps SPA HTML fallback for client-side routes', async ({ request }) => {
    const response = await request.get('/non-existent-spa-route');

    expect(response.status()).toBe(200);
    expect(response.headers()['content-type']).toContain('text/html');
    expect(await response.text()).toMatch(/<!doctype html>/i);
  });
});
