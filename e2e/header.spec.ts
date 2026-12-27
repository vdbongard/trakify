import { expect, test, type Locator, type Page } from '@playwright/test';
import {
  blockExternalTraffic,
  mockShowPageApi,
  mockTmdb,
  mockTmdbImageSize,
  mockTmdbPosterSizes,
  mockTmdbShow,
  mockTrakt,
  pathEquals,
} from './helpers/api';
import {
  breakingBad,
  makeEpisode,
  makeEpisodeFull,
  makeLastActivity,
  makeShowProgress,
  makeTmdbEpisode,
  makeTmdbSeason,
  makeTmdbShow,
  makeWatchedShowsSeed,
  theWire,
} from './helpers/fixtures';
import { seedApp } from './helpers/seed';
import { waitForViewTransition } from './helpers/transitions';

test.describe('Header', () => {
  test.beforeEach(async ({ page }) => {
    await blockExternalTraffic(page);
    await seedApp(page);
  });

  test('navigates to the progress page when tapping the logo', async ({ page }) => {
    await page.goto('/shows/watchlist');

    await page.getByRole('link', { name: 'Trakify' }).first().click();

    await expect(page).toHaveURL(/\/shows\/progress$/);
  });

  test('opens the search page from the top bar', async ({ page }) => {
    await page.goto('/shows/progress');

    await page.getByLabel('Search icon').click();

    await expect(page).toHaveURL(/\/shows\/search$/);
  });

  test('navigates through the authentication sidebar links', async ({ page }) => {
    await page.goto('/shows/progress');

    await page.getByRole('link', { name: 'Lists' }).click();
    await expect(page).toHaveURL(/\/lists$/);

    await page.getByRole('link', { name: 'Shows' }).click();
    await expect(page).toHaveURL(/\/shows\/progress$/);

    const statisticsLink = page.getByRole('link', { name: 'Statistics' });
    await statisticsLink.click();
    await expect(page).toHaveURL(/\/statistics$/);

    const statisticsItem = statisticsLink.locator('.sidenav-item');
    await expect
      .poll(async () => {
        await statisticsItem.hover();
        return Number(
          await statisticsItem.evaluate((el) => getComputedStyle(el, '::before').opacity),
        );
      })
      .toBeGreaterThan(0);
  });

  test('vertically centers desktop sidebar nav icons and labels within each nav item', async ({
    page,
  }) => {
    await page.goto('/shows/progress');

    for (const label of ['Shows', 'Lists', 'Statistics']) {
      const link = page.getByRole('link', { name: label, exact: true });
      await expect(link).toBeVisible();

      const metrics = await link.evaluate((anchor) => {
        const item = anchor.querySelector('.sidenav-item');
        const icon = anchor.querySelector('mat-icon');
        const text = anchor.querySelector('.sidenav-link-name');
        if (!item || !icon || !text) {
          throw new Error('Missing sidenav item elements');
        }
        const anchorRect = anchor.getBoundingClientRect();
        const itemRect = item.getBoundingClientRect();
        const iconRect = icon.getBoundingClientRect();
        const textRect = text.getBoundingClientRect();
        const centerY = (rect: DOMRect): number => rect.top + rect.height / 2;

        return {
          anchorTop: anchorRect.top,
          anchorHeight: anchorRect.height,
          itemTop: itemRect.top,
          itemHeight: itemRect.height,
          itemCenterY: centerY(itemRect),
          iconCenterY: centerY(iconRect),
          textCenterY: centerY(textRect),
        };
      });

      expect(
        Math.abs(metrics.anchorTop - metrics.itemTop),
        `${label} link and item tops should match`,
      ).toBeLessThanOrEqual(1);
      expect(
        Math.abs(metrics.anchorHeight - metrics.itemHeight),
        `${label} link and item heights should match`,
      ).toBeLessThanOrEqual(1);
      expect(
        Math.abs(metrics.iconCenterY - metrics.itemCenterY),
        `${label} icon should be vertically centered in its nav item`,
      ).toBeLessThanOrEqual(1);
      expect(
        Math.abs(metrics.textCenterY - metrics.itemCenterY),
        `${label} label should be vertically centered in its nav item`,
      ).toBeLessThanOrEqual(1);
      expect(
        Math.abs(metrics.iconCenterY - metrics.textCenterY),
        `${label} icon and label should align vertically`,
      ).toBeLessThanOrEqual(1);
    }
  });

  test('renders the active sidebar link background as a block and keeps hover overlay without flicker', async ({
    page,
  }) => {
    await page.goto('/shows/progress');
    await waitForViewTransition(page);

    const showsLink = page.getByRole('link', { name: 'Shows' });
    await expect(showsLink).toHaveClass(/\bactive\b/);
    await expect
      .poll(() =>
        showsLink.evaluate((el) => ({
          display: getComputedStyle(el).display,
          backgroundColor: getComputedStyle(el).backgroundColor,
        })),
      )
      .toEqual({
        display: 'block',
        backgroundColor: 'rgba(0, 0, 0, 0.08)',
      });

    const listsLink = page.getByRole('link', { name: 'Lists' });
    const listsItem = listsLink.locator('.sidenav-item');
    await listsItem.hover();
    await expect
      .poll(() => listsItem.evaluate((el) => Number(getComputedStyle(el, '::before').opacity)))
      .toBeGreaterThan(0);

    await listsItem.click();
    await expect(page).toHaveURL(/\/lists$/);
    await expect(listsLink).toHaveClass(/\bactive\b/);
    expect(
      await listsItem.evaluate((el) => Number(getComputedStyle(el, '::before').opacity)),
    ).toBeGreaterThan(0);
    await waitForViewTransition(page);
    await expect
      .poll(() => listsItem.evaluate((el) => Number(getComputedStyle(el, '::before').opacity)))
      .toBeGreaterThan(0);

    await page.mouse.move(0, 0);
    await expect
      .poll(() => listsItem.evaluate((el) => getComputedStyle(el, '::before').opacity))
      .toBe('0');
  });

  test('navigates with the top tabs', async ({ page }) => {
    await page.goto('/shows/progress');

    await page.getByRole('tab', { name: 'Upcoming' }).click();
    await expect(page).toHaveURL(/\/shows\/upcoming$/);

    await page.getByRole('tab', { name: 'Watchlist' }).click();
    await expect(page).toHaveURL(/\/shows\/watchlist$/);
  });

  test('opens Settings from the menu and switches the theme', async ({ page }) => {
    await page.goto('/shows/progress');

    await page.getByLabel('Open menu').click();
    await page.getByRole('menuitem', { name: 'Settings' }).click();
    await expect(page).toHaveURL(/\/settings$/);

    await page.getByRole('radio', { name: 'Dark' }).click();

    await expect
      .poll(() => page.evaluate(() => document.documentElement.classList.value))
      .toContain('dark-theme');
  });

  test('logs out from the menu', async ({ page }) => {
    await page.goto('/shows/progress');

    await page.getByLabel('Open menu').click();
    await page.getByRole('menuitem', { name: 'Logout' }).click();

    await expect(page).toHaveURL(/\/login$/);
    await expect(page.getByRole('button', { name: 'Login to Trakt' })).toBeVisible();
  });

  test('steps back through browser history across Show, Season, and Episode with the header back button', async ({
    page,
  }) => {
    const episode1 = makeEpisodeFull(breakingBad, { season: 1, number: 1, title: 'Pilot' });
    const tmdbEpisode1 = makeTmdbEpisode(breakingBad, 1, 1, 'Pilot', '/pilot.jpg');
    const tmdbSeason1 = makeTmdbSeason(breakingBad.ids.tmdb!, {
      seasonNumber: 1,
      episodes: [tmdbEpisode1],
    });
    const watchedSeed = makeWatchedShowsSeed([
      { show: breakingBad, completed: 0, aired: 1, next: episode1 },
    ]);
    await seedApp(page, watchedSeed);
    await mockTmdbPosterSizes(page);
    await mockTmdbImageSize(page, 'w300', 300, 169);
    await mockShowPageApi(
      page,
      breakingBad,
      makeShowProgress(breakingBad, { completed: 0, aired: 1, nextEpisode: episode1 }),
    );
    await mockTmdbShow(page, breakingBad, makeTmdbShow(breakingBad, { seasons: [tmdbSeason1] }));
    await mockTrakt(page, pathEquals(`/shows/${breakingBad.ids.trakt}/seasons`), [
      { number: 1, ids: { trakt: 101 } },
    ]);
    await mockTrakt(page, pathEquals(`/shows/${breakingBad.ids.trakt}/seasons/1`), [episode1]);
    await mockTrakt(
      page,
      pathEquals(`/shows/${breakingBad.ids.trakt}/seasons/1/episodes/1`),
      episode1,
    );
    await mockTmdb(page, pathEquals(`/3/tv/${breakingBad.ids.tmdb}/season/1`), tmdbSeason1);
    await mockTmdb(
      page,
      pathEquals(`/3/tv/${breakingBad.ids.tmdb}/season/1/episode/1`),
      tmdbEpisode1,
    );

    await page.goto('/shows/progress');
    await expect(page.getByRole('heading', { name: 'Breaking Bad' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Back' })).toHaveCount(0);

    await page
      .getByRole('link', { name: /Breaking Bad/ })
      .first()
      .click();
    await expect(page).toHaveURL('/shows/s/breaking-bad');
    await expect(page.getByRole('button', { name: 'Back' })).toBeVisible();

    await page
      .getByRole('link', { name: /Season 1/ })
      .first()
      .click();
    await expect(page).toHaveURL('/shows/s/breaking-bad/season/1');
    await expect(page.getByRole('button', { name: 'Back' })).toBeVisible();

    await page.getByRole('link', { name: /Pilot/ }).first().click();
    await expect(page).toHaveURL('/shows/s/breaking-bad/season/1/episode/1');
    await expect(page.getByRole('button', { name: 'Back' })).toBeVisible();

    await page.getByRole('button', { name: 'Back' }).click();
    await expect(page).toHaveURL('/shows/s/breaking-bad/season/1');
    await expect(page.getByRole('button', { name: 'Back' })).toBeVisible();

    await page.getByRole('button', { name: 'Back' }).click();
    await expect(page).toHaveURL('/shows/s/breaking-bad');
    await expect(page.getByRole('button', { name: 'Back' })).toBeVisible();

    await page.getByRole('button', { name: 'Back' }).click();
    await expect(page).toHaveURL('/shows/progress');
    await expect(page.getByRole('button', { name: 'Back' })).toHaveCount(0);

    // Direct-loaded Show -> Season also gets a header back arrow that returns to the Show page
    await page.goto('/shows/s/breaking-bad');
    await expect(page.getByRole('button', { name: 'Back' })).toHaveCount(0);
    await page
      .getByRole('link', { name: /Season 1/ })
      .first()
      .click();
    await expect(page).toHaveURL('/shows/s/breaking-bad/season/1');
    await expect(page.getByRole('button', { name: 'Back' })).toBeVisible();

    await page.getByRole('button', { name: 'Back' }).click();
    await expect(page).toHaveURL('/shows/s/breaking-bad');
    await expect(page.getByRole('button', { name: 'Back' })).toHaveCount(0);
  });
});

test.describe('Header logo on high-DPI mobile', () => {
  test.use({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 3,
  });

  test('renders crisp vector logo with clean Trakify link name and no console errors', async ({
    page,
  }) => {
    const consoleIssues: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error' || msg.type() === 'warning') {
        consoleIssues.push(`[${msg.type()}] ${msg.text()}`);
      }
    });

    await blockExternalTraffic(page);
    await mockTrakt(page, pathEquals('/shows/watched/weekly'), []);
    await page.goto('/shows');

    const homeLink = page.getByRole('link', { name: 'Trakify', exact: true });
    await expect(homeLink).toBeVisible();

    const logoImage = homeLink.locator('img');
    await expect(logoImage).toHaveAttribute('alt', '');
    await expect(logoImage).toHaveAttribute('src', /\.svg$/);

    const imageMetrics = await logoImage.evaluate((element: HTMLImageElement) => ({
      complete: element.complete,
      naturalWidth: element.naturalWidth,
      naturalHeight: element.naturalHeight,
    }));
    expect(imageMetrics.complete).toBe(true);
    expect(imageMetrics.naturalWidth).toBeGreaterThan(0);
    expect(imageMetrics.naturalHeight).toBeGreaterThan(0);
    expect(consoleIssues).toEqual([]);
  });
});

function isMaterialIconsFontRequest(url: string): boolean {
  return (
    /fonts\.googleapis\.com\/icon/i.test(url) || /fonts\.gstatic\.com\/s\/materialicons/i.test(url)
  );
}

function trackFontAndConsoleIssues(page: Page): {
  materialFontRequests: string[];
  consoleIssues: string[];
} {
  const materialFontRequests: string[] = [];
  const consoleIssues: string[] = [];
  page.on('request', (request) => {
    if (isMaterialIconsFontRequest(request.url())) {
      materialFontRequests.push(request.url());
    }
  });
  page.on('console', (msg) => {
    if (msg.type() === 'error' || msg.type() === 'warning') {
      consoleIssues.push(`[${msg.type()}] ${msg.text()}`);
    }
  });
  return { materialFontRequests, consoleIssues };
}

async function expectVisibleSvgIcons(icons: Locator, minCount: number): Promise<void> {
  const iconMetrics = await icons.evaluateAll((elements) =>
    elements
      .filter((element) => {
        const rect = element.getBoundingClientRect();
        return rect.width > 0 && rect.height > 0;
      })
      .map((element) => {
        const iconRect = element.getBoundingClientRect();
        const svg = element.querySelector('svg');
        const svgRect = svg?.getBoundingClientRect();
        return {
          name: element.getAttribute('data-mat-icon-name'),
          ariaHidden: element.getAttribute('aria-hidden'),
          text: element.textContent?.trim() ?? '',
          hasSvg: Boolean(svg),
          hasGraphic: Boolean(svg?.querySelector('path, rect')),
          iconWidth: iconRect.width,
          iconHeight: iconRect.height,
          svgWidth: svgRect?.width ?? 0,
          svgHeight: svgRect?.height ?? 0,
        };
      }),
  );

  expect(iconMetrics.length).toBeGreaterThanOrEqual(minCount);
  for (const icon of iconMetrics) {
    expect(icon.ariaHidden, `icon ${icon.name} should be aria-hidden`).toBe('true');
    expect(icon.text, `icon ${icon.name} should not render raw ligature text`).toBe('');
    expect(icon.hasSvg, `icon ${icon.name} should render an inline svg`).toBe(true);
    expect(icon.hasGraphic, `icon ${icon.name} svg should contain graphic paths`).toBe(true);
    expect(icon.svgWidth, `icon ${icon.name} svg should have non-zero width`).toBeGreaterThan(0);
    expect(icon.svgHeight, `icon ${icon.name} svg should have non-zero height`).toBeGreaterThan(0);
    expect(icon.svgWidth, `icon ${icon.name} svg should fit host width`).toBeLessThanOrEqual(
      icon.iconWidth + 0.5,
    );
    expect(icon.svgHeight, `icon ${icon.name} svg should fit host height`).toBeLessThanOrEqual(
      icon.iconHeight + 0.5,
    );
  }
}

test.describe('Local SVG icons', () => {
  test('renders inline SVG icons on /shows with zero Material Icons font requests or console errors', async ({
    page,
  }) => {
    const { materialFontRequests, consoleIssues } = trackFontAndConsoleIssues(page);

    await blockExternalTraffic(page);
    await mockTmdbPosterSizes(page);
    await mockTrakt(page, pathEquals('/shows/watched/weekly'), [
      {
        watcher_count: 1000,
        play_count: 1200,
        collected_count: 0,
        collector_count: 0,
        show: breakingBad,
      },
    ]);
    await mockTmdbShow(page, breakingBad, makeTmdbShow(breakingBad, { posterPath: '/bb.jpg' }));

    await page.goto('/shows');
    await expect(page.getByRole('heading', { name: 'Breaking Bad' })).toBeVisible();
    await expectVisibleSvgIcons(
      page.getByRole('button', { name: 'Open menu' }).locator('mat-icon'),
      1,
    );

    await page.getByRole('button', { name: 'Open menu' }).click();
    await expect(page.getByRole('menuitem', { name: 'Login' })).toBeVisible();
    await expectVisibleSvgIcons(page.getByRole('menu').locator('mat-icon'), 4);

    expect(materialFontRequests).toEqual([]);
    expect(consoleIssues).toEqual([]);
  });

  test('renders unclipped inline SVG icons across authenticated header, menu, navigation drawer, and Show list items', async ({
    page,
  }) => {
    const nextEpisode = makeEpisode(breakingBad, { season: 1, number: 2, title: 'The Next' });
    const watchedSeed = makeWatchedShowsSeed([
      { show: breakingBad, completed: 1, aired: 2, next: nextEpisode },
    ]);

    const lastActivity = makeLastActivity();
    await blockExternalTraffic(page);
    await mockTmdbPosterSizes(page);
    await seedApp(page, {
      ...watchedSeed,
      favorites: [breakingBad.ids.trakt],
      showsHidden: [],
      watchlist: [],
      lists: [],
      lastActivity,
    });
    await mockTrakt(page, pathEquals('/sync/last_activities'), lastActivity);
    await mockTrakt(
      page,
      pathEquals('/oauth/token'),
      {
        access_token: 'e2e-access-token',
        refresh_token: 'e2e-refresh-token',
        expires_in: 7200,
        created_at: Math.floor(Date.now() / 1000),
        token_type: 'Bearer',
      },
      { method: 'POST' },
    );
    await mockTrakt(page, pathEquals('/shows/watched/weekly'), [
      {
        watcher_count: 1000,
        play_count: 1200,
        collected_count: 0,
        collector_count: 0,
        show: breakingBad,
      },
      {
        watcher_count: 900,
        play_count: 1000,
        collected_count: 0,
        collector_count: 0,
        show: theWire,
      },
    ]);
    await mockTmdbShow(page, breakingBad, makeTmdbShow(breakingBad, { posterPath: '/bb.jpg' }));
    await mockTmdbShow(page, theWire, makeTmdbShow(theWire, { posterPath: '/wire.jpg' }));
    await mockTmdb(
      page,
      pathEquals(`/3/tv/${breakingBad.ids.tmdb}/season/1`),
      makeTmdbSeason(breakingBad.ids.tmdb!, { seasonNumber: 1 }),
    );

    const { materialFontRequests, consoleIssues } = trackFontAndConsoleIssues(page);

    await page.goto('/shows/progress');
    await expect(page.getByRole('heading', { name: 'Breaking Bad' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Filter icon' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Menu', exact: true })).toBeVisible();

    await expectVisibleSvgIcons(page.locator('t-header mat-icon'), 4);
    await expectVisibleSvgIcons(page.getByRole('navigation').first().locator('mat-icon'), 3);
    await expectVisibleSvgIcons(
      page.getByRole('button', { name: 'Favorite' }).locator('mat-icon'),
      1,
    );
    await expectVisibleSvgIcons(
      page.getByRole('button', { name: 'Menu', exact: true }).locator('mat-icon'),
      1,
    );
    await expectVisibleSvgIcons(
      page.getByRole('link', { name: 'Add show to watchlist' }).locator('mat-icon'),
      1,
    );

    await page.getByRole('button', { name: 'Open menu' }).click();
    await expect(page.getByRole('menuitem', { name: 'Logout' })).toBeVisible();
    await expectVisibleSvgIcons(page.getByRole('menu').locator('mat-icon'), 4);
    await page.keyboard.press('Escape');

    await page.getByRole('link', { name: 'Lists' }).click();
    await expect(page).toHaveURL(/\/lists$/);
    await expectVisibleSvgIcons(
      page.getByRole('button', { name: 'Create list' }).locator('mat-icon'),
      1,
    );

    await page.goto('/shows/add-show');
    await expect(page.getByRole('heading', { name: 'Breaking Bad' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'The Wire' })).toBeVisible();
    await expectVisibleSvgIcons(
      page.getByRole('button', { name: 'Show added' }).locator('mat-icon'),
      1,
    );
    await expectVisibleSvgIcons(
      page.getByRole('button', { name: 'Add show' }).locator('mat-icon'),
      1,
    );

    expect(materialFontRequests).toEqual([]);
    expect(consoleIssues).toEqual([]);
  });
});

test.describe('Document preconnect hints', () => {
  test('declares origin-only preconnect hints with crossorigin for CORS APIs and non-CORS for TMDB images', async ({
    page,
  }) => {
    await blockExternalTraffic(page);
    await mockTrakt(page, pathEquals('/shows/watched/weekly'), []);

    await page.goto('/shows');
    await expect(page.getByRole('link', { name: 'Trakify', exact: true })).toBeVisible();

    const preconnectLinks = await page.evaluate(() =>
      Array.from(document.head.querySelectorAll('link[rel="preconnect"]')).map((link) => ({
        href: link.getAttribute('href'),
        hasCrossorigin: link.hasAttribute('crossorigin'),
      })),
    );

    expect(preconnectLinks).toEqual([
      { href: 'https://fonts.gstatic.com', hasCrossorigin: true },
      { href: 'https://image.tmdb.org', hasCrossorigin: false },
      { href: 'https://api.trakt.tv', hasCrossorigin: true },
      { href: 'https://api.themoviedb.org', hasCrossorigin: true },
    ]);
  });
});

test.describe('Touch navigation state layers', () => {
  test.use({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  });

  test('does not keep hover or tap highlight overlays on bottom nav and top tab links after tapping', async ({
    page,
  }) => {
    await blockExternalTraffic(page);
    await seedApp(page, makeWatchedShowsSeed([]));
    await mockTrakt(page, pathEquals('/sync/last_activities'), makeLastActivity());
    await mockTrakt(page, pathEquals('/users/me/stats'), {
      movies: { plays: 0, watched: 0, minutes: 0, collected: 0, ratings: 0, comments: 0 },
      shows: { watched: 0, collected: 0, ratings: 0, comments: 0 },
      seasons: { ratings: 0, comments: 0 },
      episodes: { plays: 0, watched: 0, minutes: 0, collected: 0, ratings: 0, comments: 0 },
      network: { friends: 0, followers: 0, following: 0 },
      ratings: {
        total: 0,
        distribution: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 0, 7: 0, 8: 0, 9: 0, 10: 0 },
      },
    });
    await page.goto('/shows/progress');
    await expect(page.getByText('No shows to display.')).toBeVisible();
    await waitForViewTransition(page);

    const upcomingTab = page.getByRole('tab', { name: 'Upcoming' });
    await expect(upcomingTab).toBeVisible();
    await upcomingTab.click();
    await expect(page).toHaveURL(/\/shows\/upcoming$/);
    await waitForViewTransition(page);

    await expect
      .poll(async () => {
        await upcomingTab.hover();
        return upcomingTab.evaluate((el) => ({
          hovered: el.matches(':hover'),
          rippleBeforeOpacity: getComputedStyle(el.querySelector('.mdc-tab__ripple')!, '::before')
            .opacity,
        }));
      })
      .toEqual({ hovered: true, rippleBeforeOpacity: '0' });

    const statisticsLink = page.getByRole('link', { name: 'Statistics' });
    await expect(statisticsLink).toBeVisible();
    await statisticsLink.click();
    await expect(page).toHaveURL(/\/statistics$/);
    await expect(page.getByText('Watched')).toBeVisible();

    const statisticsItem = statisticsLink.locator('.sidenav-item');
    await expect
      .poll(async () => {
        await statisticsItem.hover();
        return statisticsItem.evaluate((el) => ({
          hovered: el.matches(':hover'),
          beforeOpacity: getComputedStyle(el, '::before').opacity,
        }));
      })
      .toEqual({ hovered: true, beforeOpacity: '0' });

    const hoverToken = await page.evaluate(() =>
      getComputedStyle(document.documentElement)
        .getPropertyValue('--mat-sys-hover-state-layer-opacity')
        .trim(),
    );
    expect(hoverToken).toBe('0');
  });

  test('switches the bottom nav active pill background without a delayed CSS transition during view transitions', async ({
    page,
  }) => {
    await blockExternalTraffic(page);
    await seedApp(page, makeWatchedShowsSeed([]));
    await mockTrakt(page, pathEquals('/sync/last_activities'), makeLastActivity());
    await page.goto('/shows/progress');
    await expect(page.getByText('No shows to display.')).toBeVisible();
    await waitForViewTransition(page);

    const showsIcon = page.getByRole('link', { name: 'Shows' }).locator('.icon-wrapper');
    const listsLink = page.getByRole('link', { name: 'Lists' });
    const listsIcon = listsLink.locator('.icon-wrapper');

    expect(await listsIcon.evaluate((el) => getComputedStyle(el).transitionDuration)).toBe('0s');
    expect(await showsIcon.evaluate((el) => getComputedStyle(el).backgroundColor)).toBe(
      'rgba(0, 0, 0, 0.06)',
    );

    await listsLink.click();
    await expect(listsLink).toHaveClass(/\bactive\b/);
    expect(await listsIcon.evaluate((el) => getComputedStyle(el).backgroundColor)).toBe(
      'rgba(0, 0, 0, 0.06)',
    );
    expect(await showsIcon.evaluate((el) => getComputedStyle(el).backgroundColor)).toBe(
      'rgba(0, 0, 0, 0)',
    );
  });
});

test.describe('Bottom nav with mouse hover', () => {
  test.use({
    viewport: { width: 390, height: 844 },
  });

  test('keeps hover overlay active across view transitions on bottom nav items and clears on mouse leave', async ({
    page,
  }) => {
    await blockExternalTraffic(page);
    await seedApp(page, makeWatchedShowsSeed([]));
    await mockTrakt(page, pathEquals('/sync/last_activities'), makeLastActivity());
    await page.goto('/shows/progress');
    await expect(page.getByText('No shows to display.')).toBeVisible();
    await waitForViewTransition(page);

    const listsLink = page.getByRole('link', { name: 'Lists' });
    const listsItem = listsLink.locator('.sidenav-item');
    await listsItem.hover();
    await expect
      .poll(() => listsItem.evaluate((el) => Number(getComputedStyle(el, '::before').opacity)))
      .toBeGreaterThan(0);

    await listsItem.click();
    await expect(listsLink).toHaveClass(/\bactive\b/);
    expect(
      await listsItem.evaluate((el) => Number(getComputedStyle(el, '::before').opacity)),
    ).toBeGreaterThan(0);
    await waitForViewTransition(page);
    await expect
      .poll(() => listsItem.evaluate((el) => Number(getComputedStyle(el, '::before').opacity)))
      .toBeGreaterThan(0);

    await page.mouse.move(0, 0);
    await expect
      .poll(() => listsItem.evaluate((el) => getComputedStyle(el, '::before').opacity))
      .toBe('0');
  });
});
