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

  test('keeps SPA HTML fallback for client-side routes', async ({ request }) => {
    const response = await request.get('/non-existent-spa-route');

    expect(response.status()).toBe(200);
    expect(response.headers()['content-type']).toContain('text/html');
    expect(await response.text()).toMatch(/<!doctype html>/i);
  });
});
