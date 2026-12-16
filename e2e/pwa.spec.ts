import { expect, test } from '@playwright/test';
import { blockExternalTraffic } from './helpers/api';

interface ManifestIcon {
  src: string;
  sizes: string;
  type: string;
  purpose: string;
}

interface WebManifest {
  theme_color: string;
  background_color: string;
  icons: ManifestIcon[];
}

function extractThemeColorMetas(html: string): { media: string; content: string }[] {
  const tags = html.match(/<meta\b[^>]*>/gi) ?? [];
  const metas: { media: string; content: string }[] = [];

  for (const tag of tags) {
    if (!/\bname=["']theme-color["']/i.test(tag)) continue;
    const media = /\bmedia=["']([^"']*)["']/i.exec(tag)?.[1] ?? '';
    const content = /\bcontent=["']([^"']*)["']/i.exec(tag)?.[1] ?? '';
    metas.push({ media, content });
  }

  return metas;
}

test.describe('PWA manifest and theme-color metadata', () => {
  test('serves media-aware light and dark theme-color meta tags in the HTML document', async ({
    request,
  }) => {
    const response = await request.get('/');
    expect(response.status()).toBe(200);

    const metas = extractThemeColorMetas(await response.text());
    expect(metas).toEqual([
      { media: '(prefers-color-scheme: light)', content: '#f6fef7' },
      { media: '(prefers-color-scheme: dark)', content: '#08100c' },
    ]);
  });

  test('serves manifest.webmanifest with aligned colors and reachable any and maskable PNG icons', async ({
    request,
  }) => {
    const response = await request.get('/manifest.webmanifest');
    expect(response.status()).toBe(200);
    expect(response.headers()['content-type']).toContain('application/manifest+json');

    const manifest = (await response.json()) as WebManifest;
    expect(manifest.theme_color).toBe('#08100c');
    expect(manifest.background_color).toBe('#08100c');
    expect(manifest.icons).toHaveLength(4);

    for (const icon of manifest.icons) {
      const iconResponse = await request.get(icon.src);
      expect(iconResponse.status()).toBe(200);
      expect(iconResponse.headers()['content-type']).toContain('image/png');
    }
  });

  test('updates theme-color meta tags cleanly when switching between Dark, Light, and System themes', async ({
    page,
  }) => {
    await blockExternalTraffic(page);
    await page.goto('/about');

    const readThemeColors = (): Promise<{ media: string; content: string }[]> =>
      page.evaluate(() =>
        Array.from(document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')).map(
          (meta) => ({ media: meta.media, content: meta.content }),
        ),
      );

    await expect.poll(readThemeColors).toEqual([
      { media: '(prefers-color-scheme: light)', content: '#f6fef7' },
      { media: '(prefers-color-scheme: dark)', content: '#08100c' },
    ]);

    const selectTheme = async (label: 'Dark' | 'Light' | 'System'): Promise<void> => {
      await page.getByRole('button', { name: 'Open menu' }).click();
      await page.getByRole('menuitem', { name: 'Theme' }).click();
      await page.getByRole('menuitem', { name: label }).click();
    };

    await selectTheme('Dark');
    await expect.poll(readThemeColors).toEqual([
      { media: '(prefers-color-scheme: light)', content: '#08100c' },
      { media: '(prefers-color-scheme: dark)', content: '#08100c' },
    ]);

    await selectTheme('Light');
    await expect.poll(readThemeColors).toEqual([
      { media: '(prefers-color-scheme: light)', content: '#f6fef7' },
      { media: '(prefers-color-scheme: dark)', content: '#f6fef7' },
    ]);

    await selectTheme('System');
    await expect.poll(readThemeColors).toEqual([
      { media: '(prefers-color-scheme: light)', content: '#f6fef7' },
      { media: '(prefers-color-scheme: dark)', content: '#08100c' },
    ]);
  });
});
