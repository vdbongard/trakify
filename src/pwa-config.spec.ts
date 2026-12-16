import ngswConfig from '../ngsw-config.json';

interface DataGroup {
  name: string;
  urls: string[];
  cacheConfig: {
    strategy?: string;
    maxSize?: number;
    maxAge?: string;
    timeout?: string;
    cacheOpaqueResponses?: boolean;
  };
}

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

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

function readPngDimensions(bytes: Uint8Array): { width: number; height: number } {
  expect(bytes.byteLength).toBeGreaterThanOrEqual(24);
  expect(Array.from(bytes.subarray(0, 8))).toEqual(PNG_SIGNATURE);

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  return {
    width: view.getUint32(16, false),
    height: view.getUint32(20, false),
  };
}

describe('ngsw-config.json service worker data groups', () => {
  const dataGroups = ngswConfig.dataGroups as DataGroup[];

  function getDataGroup(name: string): DataGroup | undefined {
    return dataGroups.find((group) => group.name === name);
  }

  it('caches tmdb-images with performance (cache-first) strategy, opaque response caching, no timeout, and bounded size/age', () => {
    const tmdbImages = getDataGroup('tmdb-images');

    expect(tmdbImages).toBeDefined();
    expect(tmdbImages?.urls).toEqual(['https://image.tmdb.org/**']);
    expect(tmdbImages?.cacheConfig.strategy).toBe('performance');
    expect(tmdbImages?.cacheConfig.cacheOpaqueResponses).toBe(true);
    expect(tmdbImages?.cacheConfig.timeout).toBeUndefined();
    expect(tmdbImages?.cacheConfig.maxSize).toBeGreaterThan(0);
    expect(tmdbImages?.cacheConfig.maxSize).toBeLessThanOrEqual(1000);
    expect(tmdbImages?.cacheConfig.maxAge).toBe('14d');
  });

  it.each(['trakt-api', 'tmdb-api'])(
    'keeps %s on freshness strategy so API responses are never served stale by the service worker',
    (groupName) => {
      const group = getDataGroup(groupName);

      expect(group).toBeDefined();
      expect(group?.cacheConfig.strategy).toBe('freshness');
    },
  );
});

describe('manifest.webmanifest PWA icons and theme colors', () => {
  it('declares dark surface theme/background colors, separate any and maskable 192/512 icons, and valid PNG assets', async () => {
    const response = await fetch('/manifest.webmanifest');
    expect(response.ok).toBe(true);

    const manifest = (await response.json()) as WebManifest;
    expect(manifest.theme_color).toBe('#08100c');
    expect(manifest.background_color).toBe('#08100c');

    const expectedVariants = [
      { purpose: 'any', sizes: '192x192' },
      { purpose: 'any', sizes: '512x512' },
      { purpose: 'maskable', sizes: '192x192' },
      { purpose: 'maskable', sizes: '512x512' },
    ];

    for (const variant of expectedVariants) {
      expect(
        manifest.icons.some(
          (icon) =>
            icon.purpose === variant.purpose &&
            icon.sizes === variant.sizes &&
            icon.type === 'image/png',
        ),
      ).toBe(true);
    }

    expect(
      manifest.icons.every((icon) => icon.purpose === 'any' || icon.purpose === 'maskable'),
    ).toBe(true);

    for (const icon of manifest.icons) {
      const iconResponse = await fetch(icon.src);
      expect(iconResponse.ok).toBe(true);
      expect(iconResponse.headers.get('content-type')).toContain('image/png');
      const bytes = new Uint8Array(await iconResponse.arrayBuffer());
      const { width, height } = readPngDimensions(bytes);
      expect(`${width}x${height}`).toBe(icon.sizes);
    }
  });
});
