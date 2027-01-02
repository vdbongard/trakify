import { expect, test } from '@playwright/test';
import { queryKeys } from '../src/app/core/query/query-keys';
import {
  blockExternalTraffic,
  createResponseGate,
  mockShowPageApi,
  mockTmdb,
  mockTmdbPosterSizes,
  mockTrakt,
  pathEquals,
} from './helpers/api';
import {
  breakingBad,
  makeShowProgress,
  makeTmdbShow,
  makeWatchedShowsSeed,
  theWire,
} from './helpers/fixtures';
import { readPersistedQueryCache, seedApp } from './helpers/seed';
import {
  probeOverlayDuringViewTransition,
  readOverlayTransitionProbe,
  recordedNames,
  recordTransitionNames,
  waitForViewTransition,
} from './helpers/transitions';

const actorTmdbId = 17419;
const actorSlug = 'bryan-cranston';
const secondActorTmdbId = 17605;
const secondActorSlug = 'idris-elba';
const creatorTmdbId = 66633;
const creatorSlug = 'vince-gilligan';

test.describe('People page', () => {
  test.beforeEach(async ({ page }) => {
    await blockExternalTraffic(page);
  });

  test('navigates from Show Cast to the People page, displays Cast/Crew/From My History/Details/Trakt link, and opens a Show from credits', async ({
    page,
  }) => {
    const watchedSeed = makeWatchedShowsSeed([{ show: breakingBad, completed: 1 }]);
    await seedApp(page, watchedSeed);
    await mockTmdbPosterSizes(page);
    await mockShowPageApi(page, breakingBad, makeShowProgress(breakingBad, { completed: 1 }));
    await mockShowPageApi(page, theWire);

    await mockTmdb(page, pathEquals(`/3/tv/${breakingBad.ids.tmdb}`), {
      ...makeTmdbShow(breakingBad, { posterPath: '/bb-poster.jpg' }),
      created_by: [
        {
          credit_id: 'creator-1',
          gender: 2,
          id: creatorTmdbId,
          name: 'Vince Gilligan',
          profile_path: null,
        },
      ],
      aggregate_credits: {
        cast: [
          {
            adult: false,
            gender: 2,
            id: actorTmdbId,
            known_for_department: 'Acting',
            name: 'Bryan Cranston',
            original_name: 'Bryan Cranston',
            popularity: 50,
            profile_path: '/cranston.jpg',
            roles: [{ credit_id: 'role-1', character: 'Walter White', episode_count: 62 }],
            total_episode_count: 62,
            order: 0,
          },
        ],
      },
    });
    await mockTmdb(page, pathEquals(`/3/tv/${theWire.ids.tmdb}`), {
      ...makeTmdbShow(theWire, { posterPath: '/wire-poster.jpg' }),
      status: 'Pilot',
      aggregate_credits: {
        cast: [
          {
            adult: false,
            gender: 2,
            id: secondActorTmdbId,
            known_for_department: 'Acting',
            name: 'Idris Elba',
            original_name: 'Idris Elba',
            popularity: 40,
            profile_path: '/elba.jpg',
            roles: [{ credit_id: 'role-2', character: 'Stringer Bell', episode_count: 37 }],
            total_episode_count: 37,
            order: 0,
          },
        ],
      },
    });
    await mockTrakt(page, pathEquals(`/shows/${theWire.ids.trakt}/people`), {
      cast: [{ person: { ids: { slug: secondActorSlug, tmdb: secondActorTmdbId } } }],
      crew: {},
    });
    await mockTrakt(page, pathEquals(`/people/${secondActorSlug}`), {
      name: 'Idris Elba',
      ids: { trakt: 3, slug: secondActorSlug, imdb: 'nm0252961', tmdb: secondActorTmdbId },
      biography: 'Idris Elba biography.',
    });
    await mockTrakt(page, pathEquals(`/people/${secondActorSlug}/shows`), {
      cast: [
        { character: 'Stringer Bell', episode_count: 37, series_regular: true, show: theWire },
      ],
      crew: {},
    });
    await mockTmdb(page, pathEquals(`/3/person/${secondActorTmdbId}`), {
      id: secondActorTmdbId,
      name: 'Idris Elba',
      biography: 'Idris Elba biography.',
      known_for_department: 'Acting',
      profile_path: '/elba.jpg',
    });
    await mockTrakt(page, pathEquals(`/shows/${breakingBad.ids.trakt}/people`), {
      cast: [{ person: { ids: { slug: actorSlug, tmdb: actorTmdbId } } }],
      crew: {
        production: [{ person: { ids: { slug: creatorSlug, tmdb: creatorTmdbId } } }],
      },
    });
    await mockTrakt(page, pathEquals(`/people/${actorSlug}`), {
      name: 'Bryan Cranston',
      ids: { trakt: 1, slug: actorSlug, imdb: 'nm0186505', tmdb: actorTmdbId },
      biography: 'Trakt biography for Bryan Cranston.',
      birthday: '1956-03-07',
      birthplace: 'Hollywood, California, USA',
      height: 179,
      social_ids: {
        instagram: 'bryancranston',
        wikipedia: 'https://en.wikipedia.org/wiki/Bryan_Cranston',
      },
    });
    await mockTrakt(page, pathEquals(`/people/${actorSlug}/shows`), {
      cast: [
        {
          character: 'Walter White',
          episode_count: 62,
          series_regular: true,
          show: breakingBad,
        },
        {
          character: 'Guest Executive',
          episode_count: 4,
          series_regular: false,
          show: theWire,
        },
      ],
      crew: {
        production: [
          {
            job: 'Producer',
            episode_count: 29,
            show: breakingBad,
          },
        ],
      },
    });
    await mockTmdb(page, pathEquals(`/3/person/${actorTmdbId}`), {
      id: actorTmdbId,
      name: 'Bryan Cranston',
      biography: 'Bryan Lee Cranston is an American actor and producer.',
      birthday: '1956-03-07',
      deathday: null,
      place_of_birth: 'Hollywood, California, USA',
      known_for_department: 'Acting',
      profile_path: '/cranston.jpg',
      external_ids: {
        imdb_id: 'nm0186505',
        instagram_id: 'bryancranston',
      },
    });

    const consoleErrors: string[] = [];
    page.on('console', (message) => {
      if (message.type() === 'error') consoleErrors.push(message.text());
    });

    await recordTransitionNames(page);
    await page.goto('/shows/s/breaking-bad');
    await expect(page.getByRole('heading', { name: 'Breaking Bad' })).toBeVisible();

    await expect(page.locator('t-show-cast t-poster-carousel')).not.toHaveAttribute('title');
    const showCastRegion = page.getByRole('region', { name: 'Cast' });
    const trackMetrics = await showCastRegion.locator('.carousel-track').evaluate((track) => {
      const card = track.querySelector('.carousel-card') as HTMLElement;
      const poster = card.querySelector('.poster-wrapper') as HTMLElement;
      const info = card.querySelector('.carousel-info') as HTMLElement;
      const gap = parseFloat(getComputedStyle(card).rowGap);
      const paddingBottom = parseFloat(getComputedStyle(track).paddingBottom);
      const reservedScrollbarHeight =
        parseFloat(getComputedStyle(track).getPropertyValue('--carousel-scrollbar-height')) || 0;
      return {
        trackOuterHeight: Math.round(track.getBoundingClientRect().height),
        expectedHeight: Math.round(
          poster.getBoundingClientRect().height +
            gap +
            info.getBoundingClientRect().height +
            paddingBottom +
            reservedScrollbarHeight,
        ),
      };
    });
    expect(trackMetrics.trackOuterHeight).toBe(trackMetrics.expectedHeight);
    await showCastRegion.getByText('Bryan Cranston').click();
    await expect(page).toHaveURL('/shows/s/breaking-bad');
    const castLink = showCastRegion.getByRole('link').first();
    await expect(castLink).toHaveAttribute('href', `/people/${actorSlug}`);
    await expect(castLink).toHaveAttribute('title', 'Bryan Cranston');
    await castLink.click();

    await expect(page).toHaveURL(`/people/${actorSlug}`);
    await expect(page.getByRole('heading', { level: 1, name: 'Bryan Cranston' })).toBeVisible();
    await expect(
      page.getByText('Bryan Lee Cranston is an American actor and producer.'),
    ).toBeVisible();

    // Details sit directly below Header and above Cast/Crew carousels
    const sectionOrder = await page
      .locator('t-person .container > *')
      .evaluateAll((elements) => elements.map((element) => element.tagName.toLowerCase()));
    expect(sectionOrder.slice(0, 3)).toEqual([
      't-person-header',
      't-person-details',
      't-person-credits-carousel',
    ]);

    const castRegion = page.getByRole('region', { name: 'Cast' });
    await expect(page.getByRole('heading', { level: 2 })).toHaveText([
      'Details',
      'Cast',
      'Crew',
      'From My History',
      'Links',
    ]);
    await expect(castRegion.getByRole('link')).toHaveCount(2);
    await expect(castRegion.getByRole('link').first()).toHaveAttribute('title', breakingBad.title);
    await expect(castRegion.getByText('Walter White')).toBeVisible();
    await castRegion.getByText('Walter White').click();
    await expect(page).toHaveURL(`/people/${actorSlug}`);
    await expect(castRegion.getByText(`${breakingBad.year} · 62 eps`)).toBeVisible();
    await expect(castRegion.getByText('Guest Executive')).toBeVisible();
    await expect(castRegion.getByText(`${theWire.year} · 4 eps`)).toBeVisible();

    await expect(page.getByText('Birthday: 7. Mar. 1956')).toBeVisible();
    await expect(page.getByText(/^Age:\s*\d+$/)).toBeVisible();
    await expect(page.getByText('Height: 1.79 m')).toBeVisible();
    await expect(page.getByText('Birthplace: Hollywood, California, USA')).toBeVisible();

    const traktLink = page.getByRole('link', { name: 'Trakt' });
    await expect(traktLink).toHaveAttribute('href', `https://app.trakt.tv/people/${actorSlug}`);
    await expect(page.getByRole('link', { name: 'TMDB' })).toHaveAttribute(
      'href',
      `https://www.themoviedb.org/person/${actorTmdbId}`,
    );

    // 1. Show -> Person (click): portrait morphs, show poster must NOT fly into carousel
    await waitForViewTransition(page);
    let transitions = await recordedNames(page);
    expect(transitions.old.at(-1)).toContain(`person-${actorSlug}`);
    expect(transitions.new.at(-1)).toContain(`person-${actorSlug}`);
    expect(transitions.new.at(-1)).not.toContain(`show-${breakingBad.ids.slug}`);

    // 2. Person -> Show (browser back): portrait morphs back to Show cast
    await page.evaluate(() => window.scrollTo(0, 0));
    await expect(page.locator('t-person-header .poster-frame')).toHaveCSS(
      'view-transition-name',
      `person-${actorSlug}`,
    );
    await page.goBack();
    await expect(page).toHaveURL('/shows/s/breaking-bad');
    await waitForViewTransition(page);
    transitions = await recordedNames(page);
    expect(transitions.old.at(-1)).toContain(`person-${actorSlug}`);
    expect(transitions.new.at(-1)).toContain(`person-${actorSlug}`);
    expect(transitions.old.at(-1)).not.toContain(`show-${breakingBad.ids.slug}`);

    // 3. Show -> Person (browser forward): portrait morphs forward to People header
    await page.goForward();
    await expect(page).toHaveURL(`/people/${actorSlug}`);
    await waitForViewTransition(page);
    transitions = await recordedNames(page);
    expect(transitions.old.at(-1)).toContain(`person-${actorSlug}`);
    expect(transitions.new.at(-1)).toContain(`person-${actorSlug}`);
    expect(transitions.new.at(-1)).not.toContain(`show-${breakingBad.ids.slug}`);

    // Open portrait lightbox and close with browser back
    await page.locator('t-person-header a.image-link').click();
    await expect(page.locator('.pswp--open')).toBeVisible();
    await expect(page).toHaveURL(/#artwork=profile$/);
    await page.goBack();
    await expect(page.locator('.pswp--open')).toHaveCount(0);
    await expect(page).toHaveURL(`/people/${actorSlug}`);

    // 4. Person -> Show B (click credit card): show poster morphs to Show header, portrait suppressed
    await page
      .locator('t-person-credits-carousel')
      .first()
      .getByRole('link', { name: /The Wire/ })
      .click();
    await expect(page).toHaveURL('/shows/s/the-wire');
    await expect(page.getByRole('heading', { name: 'The Wire' })).toBeVisible();
    await waitForViewTransition(page);
    transitions = await recordedNames(page);
    expect(transitions.old.at(-1)).toContain(`show-${theWire.ids.slug}`);
    expect(transitions.new.at(-1)).toContain(`show-${theWire.ids.slug}`);
    expect(transitions.old.at(-1)).not.toContain(`person-${actorSlug}`);

    // 5. Show B -> Person (browser back): show poster morphs back to credit card
    await page.goBack();
    await expect(page).toHaveURL(`/people/${actorSlug}`);
    await waitForViewTransition(page);
    transitions = await recordedNames(page);
    expect(transitions.old.at(-1)).toContain(`show-${theWire.ids.slug}`);
    expect(transitions.new.at(-1)).toContain(`show-${theWire.ids.slug}`);

    // 6. Person -> Show B (browser forward): show poster morphs forward to Show header
    await page.goForward();
    await expect(page).toHaveURL('/shows/s/the-wire');
    await waitForViewTransition(page);
    transitions = await recordedNames(page);
    expect(transitions.old.at(-1)).toContain(`show-${theWire.ids.slug}`);
    expect(transitions.new.at(-1)).toContain(`show-${theWire.ids.slug}`);

    // 7. Clicking a Cast member on a credit-opened Show prioritizes THAT actor's portrait morph (and back/forward)
    const secondCastLink = page.getByRole('region', { name: 'Cast' }).getByRole('link').first();
    await expect(secondCastLink).toHaveAttribute('href', `/people/${secondActorSlug}`);
    await secondCastLink.click();
    await expect(page).toHaveURL(`/people/${secondActorSlug}`);
    await expect(page.getByRole('heading', { level: 1, name: 'Idris Elba' })).toBeVisible();
    await waitForViewTransition(page);
    transitions = await recordedNames(page);
    expect(transitions.old.at(-1)).toContain(`person-${secondActorSlug}`);
    expect(transitions.new.at(-1)).toContain(`person-${secondActorSlug}`);
    expect(transitions.new.at(-1)).not.toContain(`show-${theWire.ids.slug}`);

    await page.goBack();
    await expect(page).toHaveURL('/shows/s/the-wire');
    await waitForViewTransition(page);
    transitions = await recordedNames(page);
    expect(transitions.old.at(-1)).toContain(`person-${secondActorSlug}`);
    expect(transitions.new.at(-1)).toContain(`person-${secondActorSlug}`);

    // Header back button returns from Show B to Actor A with Show poster morph and keeps back state
    await page.getByRole('button', { name: 'Back' }).click();
    await expect(page).toHaveURL(`/people/${actorSlug}`);
    await expect(page.getByRole('button', { name: 'Back' })).toBeVisible();
    await waitForViewTransition(page);
    transitions = await recordedNames(page);
    expect(transitions.old.at(-1)).toContain(`show-${theWire.ids.slug}`);
    expect(transitions.new.at(-1)).toContain(`show-${theWire.ids.slug}`);
    expect(transitions.new.at(-1)).not.toContain(`person-${actorSlug}`);

    // Confirm TMDB status "Pilot" triggered zero Zod validation errors
    expect(consoleErrors.filter((message) => message.includes('ZodErrors'))).toEqual([]);
  });

  test('keeps the header back button on the Show page when stepping back from the People page and returns to Progress', async ({
    page,
  }) => {
    const watchedSeed = makeWatchedShowsSeed([{ show: breakingBad, completed: 1 }]);
    await seedApp(page, watchedSeed);
    await mockTmdbPosterSizes(page);
    await mockShowPageApi(page, breakingBad, makeShowProgress(breakingBad, { completed: 1 }));

    await mockTmdb(page, pathEquals(`/3/tv/${breakingBad.ids.tmdb}`), {
      ...makeTmdbShow(breakingBad, { posterPath: '/bb-poster.jpg' }),
      aggregate_credits: {
        cast: [
          {
            adult: false,
            gender: 2,
            id: actorTmdbId,
            known_for_department: 'Acting',
            name: 'Bryan Cranston',
            original_name: 'Bryan Cranston',
            popularity: 50,
            profile_path: '/cranston.jpg',
            roles: [{ credit_id: 'role-1', character: 'Walter White', episode_count: 62 }],
            total_episode_count: 62,
            order: 0,
          },
        ],
      },
    });
    await mockTrakt(page, pathEquals(`/shows/${breakingBad.ids.trakt}/people`), {
      cast: [{ person: { ids: { slug: actorSlug, tmdb: actorTmdbId } } }],
      crew: {},
    });
    await mockTrakt(page, pathEquals(`/people/${actorSlug}`), {
      name: 'Bryan Cranston',
      ids: { trakt: 1, slug: actorSlug, imdb: 'nm0186505', tmdb: actorTmdbId },
      biography: 'Trakt bio.',
    });
    await mockTrakt(page, pathEquals(`/people/${actorSlug}/shows`), {
      cast: [
        { character: 'Walter White', episode_count: 62, series_regular: true, show: breakingBad },
      ],
      crew: {},
    });
    await mockTmdb(page, pathEquals(`/3/person/${actorTmdbId}`), {
      id: actorTmdbId,
      name: 'Bryan Cranston',
      biography: 'TMDB bio.',
      known_for_department: 'Acting',
      profile_path: '/cranston.jpg',
    });

    await recordTransitionNames(page);
    await page.goto('/shows/progress');
    await expect(page.getByRole('heading', { name: 'Breaking Bad' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Back' })).toHaveCount(0);

    await page
      .getByRole('link', { name: /Breaking Bad/ })
      .first()
      .click();
    await expect(page).toHaveURL('/shows/s/breaking-bad');
    await expect(page.getByRole('button', { name: 'Back' })).toBeVisible();

    await page.getByRole('region', { name: 'Cast' }).getByRole('link').first().click();
    await expect(page).toHaveURL(`/people/${actorSlug}`);
    await expect(page.getByRole('heading', { level: 1, name: 'Bryan Cranston' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Back' })).toBeVisible();
    await waitForViewTransition(page);

    // Header back from People to Show behaves like browser back and keeps the Show page back arrow
    await page.getByRole('button', { name: 'Back' }).click();
    await expect(page).toHaveURL('/shows/s/breaking-bad');
    await expect(page.getByRole('button', { name: 'Back' })).toBeVisible();
    await waitForViewTransition(page);
    const transitions = await recordedNames(page);
    expect(transitions.old.at(-1)).toContain(`person-${actorSlug}`);
    expect(transitions.new.at(-1)).toContain(`person-${actorSlug}`);

    // Header back from Show returns to Progress and hides the back arrow
    await page.getByRole('button', { name: 'Back' }).click();
    await expect(page).toHaveURL('/shows/progress');
    await expect(page.getByRole('button', { name: 'Back' })).toHaveCount(0);

    // Browser forward still works because header back popped history rather than pushing a new entry
    await page.goForward();
    await expect(page).toHaveURL('/shows/s/breaking-bad');
    await expect(page.getByRole('button', { name: 'Back' })).toBeVisible();
  });

  test('opens a creator from Show Details with Crew ordered before Cast', async ({ page }) => {
    await seedApp(page, {}, { auth: false });
    await mockTmdbPosterSizes(page);
    await mockShowPageApi(page, breakingBad);

    await mockTmdb(page, pathEquals(`/3/tv/${breakingBad.ids.tmdb}`), {
      ...makeTmdbShow(breakingBad),
      created_by: [
        {
          credit_id: 'creator-1',
          gender: 2,
          id: creatorTmdbId,
          name: 'Vince Gilligan',
          profile_path: null,
        },
      ],
    });
    await mockTrakt(page, pathEquals(`/shows/${breakingBad.ids.trakt}/people`), {
      cast: [],
      crew: {
        writing: [{ person: { ids: { slug: creatorSlug, tmdb: creatorTmdbId } } }],
      },
    });
    await mockTrakt(page, pathEquals(`/people/${creatorSlug}`), {
      name: 'Vince Gilligan',
      ids: { trakt: 2, slug: creatorSlug, imdb: 'nm0319213', tmdb: creatorTmdbId },
      known_for_department: 'Writing',
    });
    await mockTrakt(page, pathEquals(`/people/${creatorSlug}/shows`), {
      cast: [
        {
          character: 'Cameo',
          episode_count: 1,
          series_regular: false,
          show: theWire,
        },
      ],
      crew: {
        writing: [{ job: 'Creator', episode_count: 62, show: breakingBad }],
      },
    });
    await mockTmdb(page, pathEquals(`/3/person/${creatorTmdbId}`), {
      id: creatorTmdbId,
      name: 'Vince Gilligan',
      biography: 'Creator of Breaking Bad.',
      known_for_department: 'Writing',
      profile_path: null,
    });
    await mockTmdb(page, pathEquals(`/3/tv/${theWire.ids.tmdb}`), makeTmdbShow(theWire));

    await page.goto('/shows/s/breaking-bad');
    const creatorLink = page.locator('t-show-details a.creator-link', {
      hasText: 'Vince Gilligan',
    });
    await expect(creatorLink).toHaveAttribute('href', `/people/${creatorSlug}`);
    await creatorLink.click();

    await expect(page).toHaveURL(`/people/${creatorSlug}`);
    await expect(page.getByRole('heading', { level: 1, name: 'Vince Gilligan' })).toBeVisible();
    // Logged out => From My History is hidden; Crew precedes Cast for Writing department
    await expect(page.locator('t-person-credits-carousel h2')).toHaveText(['Crew', 'Cast']);
  });

  test('resolves a person via /people/tmdb/:tmdbId when Trakt slug was not mapped on the show', async ({
    page,
  }) => {
    await seedApp(page, {}, { auth: false });
    await mockTmdbPosterSizes(page);

    await mockTrakt(page, pathEquals('/search/tmdb/55555'), []);
    await mockTmdb(page, pathEquals('/3/person/55555'), {
      id: 55555,
      name: 'TMDB Only Performer',
      biography: 'Profile available only on TMDB.',
      known_for_department: 'Acting',
      profile_path: null,
    });

    await page.goto('/people/tmdb/55555');

    await expect(
      page.getByRole('heading', { level: 1, name: 'TMDB Only Performer' }),
    ).toBeVisible();
    await expect(page.getByText('Profile available only on TMDB.')).toBeVisible();
    await expect(page.locator('t-person-links a')).toHaveText(['TMDB']);
    await expect(page.locator('t-person-credits-carousel')).toHaveCount(0);
  });

  test('avoids layout shifts on reload while Trakt person and credits resolve after TMDB', async ({
    page,
  }) => {
    await seedApp(page, {}, { auth: false });
    await mockTmdbPosterSizes(page);

    const traktPersonGate = createResponseGate();
    const traktShowsGate = createResponseGate();
    const tmdbShowGate = createResponseGate();

    await mockTrakt(
      page,
      pathEquals(`/people/${actorSlug}`),
      {
        name: 'Bryan Cranston',
        ids: { trakt: 1, slug: actorSlug, imdb: 'nm0186505', tmdb: actorTmdbId },
        biography: 'Trakt bio.',
        birthday: '1956-03-07',
        birthplace: 'Hollywood, California, USA',
        height: 179,
        social_ids: {
          wikipedia: 'https://en.wikipedia.org/wiki/Bryan_Cranston',
        },
      },
      { gate: traktPersonGate.wait },
    );
    await mockTrakt(
      page,
      pathEquals(`/people/${actorSlug}/shows`),
      {
        cast: [
          {
            character: 'Walter White',
            episode_count: 62,
            series_regular: true,
            show: breakingBad,
          },
        ],
        crew: {},
      },
      { gate: traktShowsGate.wait },
    );
    await mockTmdb(page, pathEquals(`/3/person/${actorTmdbId}`), {
      id: actorTmdbId,
      name: 'Bryan Cranston',
      biography: 'TMDB bio.',
      birthday: '1956-03-07',
      place_of_birth: 'Hollywood, California, USA',
      known_for_department: 'Acting',
      profile_path: '/cranston.jpg',
      external_ids: { imdb_id: 'nm0186505' },
    });
    await mockTmdb(
      page,
      pathEquals(`/3/tv/${breakingBad.ids.tmdb}`),
      makeTmdbShow(breakingBad, { posterPath: '/bb-poster.jpg' }),
      { gate: tmdbShowGate.wait },
    );

    // Seed history.state with personPreview like a browser reload after navigating from a Show page
    await page.addInitScript(
      ({ slug, tmdbId }) => {
        history.replaceState(
          {
            personPreview: {
              name: 'Bryan Cranston',
              slug,
              tmdbId,
              profilePath: '/cranston.jpg',
              knownForDepartment: 'Acting',
            },
          },
          '',
        );
      },
      { slug: actorSlug, tmdbId: actorTmdbId },
    );

    await page.goto(`/people/${actorSlug}`);
    await expect(page.getByRole('heading', { level: 1, name: 'Bryan Cranston' })).toBeVisible();

    // Neither partial Details nor Links render before Trakt person and shows settle
    await expect(page.getByRole('heading', { level: 2, name: 'Details' })).toHaveCount(0);
    await expect(page.getByRole('heading', { level: 2, name: 'Links' })).toHaveCount(0);

    traktPersonGate.release();
    await expect(page.getByText('Height: 1.79 m')).toBeVisible();
    await expect(page.getByText('Birthday: 7. Mar. 1956')).toBeVisible();
    // Links still wait for credits so Links never renders above Cast and jumps down
    await expect(page.getByRole('heading', { level: 2, name: 'Links' })).toHaveCount(0);

    traktShowsGate.release();
    await expect(page.getByRole('heading', { level: 2, name: 'Cast' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Trakt' })).toBeVisible();

    // While TMDB show poster is still loading, do NOT flash /poster.png
    const castRegion = page.getByRole('region', { name: 'Cast' });
    await expect(castRegion.locator('img[src*="/poster.png"]')).toHaveCount(0);

    tmdbShowGate.release();
    await expect(castRegion.locator('img[src*="bb-poster.jpg"]')).toBeVisible();
  });

  test('persists TMDB Show summaries in IndexedDB on the People page only for library shows, and promotes surfed shows when opened', async ({
    page,
  }) => {
    const watchedSeed = makeWatchedShowsSeed([{ show: breakingBad, completed: 1 }]);
    await seedApp(page, watchedSeed);
    await mockTmdbPosterSizes(page);
    await mockShowPageApi(page, theWire);

    await mockTrakt(page, pathEquals(`/people/${actorSlug}`), {
      name: 'Bryan Cranston',
      ids: { trakt: 1, slug: actorSlug, imdb: 'nm0186505', tmdb: actorTmdbId },
      biography: 'Trakt bio.',
    });
    await mockTrakt(page, pathEquals(`/people/${actorSlug}/shows`), {
      cast: [
        { character: 'Walter White', episode_count: 62, series_regular: true, show: breakingBad },
        { character: 'Guest Role', episode_count: 1, series_regular: false, show: theWire },
      ],
      crew: {},
    });
    await mockTmdb(page, pathEquals(`/3/person/${actorTmdbId}`), {
      id: actorTmdbId,
      name: 'Bryan Cranston',
      biography: 'TMDB bio.',
      known_for_department: 'Acting',
      profile_path: '/cranston.jpg',
    });
    await mockTmdb(
      page,
      pathEquals(`/3/tv/${breakingBad.ids.tmdb}`),
      makeTmdbShow(breakingBad, { posterPath: '/bb-poster.jpg' }),
    );
    await mockTmdb(
      page,
      pathEquals(`/3/tv/${theWire.ids.tmdb}`),
      makeTmdbShow(theWire, { posterPath: '/wire-poster.jpg' }),
    );
    await mockTrakt(page, pathEquals(`/shows/${theWire.ids.trakt}/people`), { cast: [], crew: {} });

    await page.goto(`/people/${actorSlug}`);

    const castRegion = page.getByRole('region', { name: 'Cast' });
    await expect(castRegion.locator('img[src*="bb-poster.jpg"]')).toBeVisible();
    await expect(castRegion.locator('img[src*="wire-poster.jpg"]')).toBeVisible();

    const breakingBadKey = JSON.stringify(queryKeys.tmdbShow(breakingBad.ids.tmdb, 'en-US'));
    const theWireKey = JSON.stringify(queryKeys.tmdbShow(theWire.ids.tmdb, 'en-US'));
    const readPersistedQueryKeys = async (): Promise<string[]> => {
      const persisted = await readPersistedQueryCache(page);
      return persisted?.clientState.queries.map((query) => JSON.stringify(query.queryKey)) ?? [];
    };

    await expect.poll(readPersistedQueryKeys).toContain(breakingBadKey);
    expect(await readPersistedQueryKeys()).not.toContain(theWireKey);

    await castRegion.getByRole('link', { name: /The Wire/ }).click();
    await expect(page).toHaveURL(/\/shows\/s\/the-wire$/);
    await expect(page.getByRole('heading', { level: 1, name: 'The Wire' })).toBeVisible();

    await expect.poll(readPersistedQueryKeys).toContain(theWireKey);
  });

  test('waits for the initial view transition to finish before opening the profile lightbox on reload', async ({
    page,
  }) => {
    await seedApp(page);
    await mockTmdbPosterSizes(page);
    await probeOverlayDuringViewTransition(page, '.pswp');

    await mockTrakt(page, pathEquals(`/people/${actorSlug}`), {
      name: 'Bryan Cranston',
      ids: { trakt: 1, slug: actorSlug, imdb: 'nm0186505', tmdb: actorTmdbId },
      biography: 'Trakt bio.',
    });
    await mockTrakt(page, pathEquals(`/people/${actorSlug}/shows`), { cast: [], crew: {} });
    await mockTmdb(page, pathEquals(`/3/person/${actorTmdbId}`), {
      id: actorTmdbId,
      name: 'Bryan Cranston',
      biography: 'TMDB bio.',
      known_for_department: 'Acting',
      profile_path: '/cranston.jpg',
    });

    await page.goto(`/people/${actorSlug}#artwork=profile`);
    await expect(page.locator('.pswp--open')).toBeVisible();

    await page.reload();

    await expect(page.locator('.pswp--open')).toBeVisible();
    const probe = await readOverlayTransitionProbe(page);
    expect(probe.viewTransitionCount).toBeGreaterThan(0);
    expect(probe.openedDuringTransition).toBe(false);
  });

  test('loads additional credits when scrolling a People carousel horizontally to the end', async ({
    page,
  }) => {
    const creditCount = 45;
    await seedApp(page, {}, { auth: false });
    await mockTmdbPosterSizes(page);

    await mockTrakt(page, pathEquals(`/people/${actorSlug}`), {
      name: 'Bryan Cranston',
      ids: { trakt: 1, slug: actorSlug, imdb: 'nm0186505', tmdb: actorTmdbId },
      biography: 'Trakt bio.',
    });
    await mockTrakt(page, pathEquals(`/people/${actorSlug}/shows`), {
      cast: Array.from({ length: creditCount }, (_, index) => {
        const number = index + 1;
        return {
          character: `Credit Role ${number}`,
          episode_count: 100 - number,
          series_regular: true,
          show: {
            title: `Credit Show ${number}`,
            year: 2024,
            ids: {
              trakt: 8000 + number,
              slug: `credit-show-${number}`,
              tvdb: null,
              imdb: null,
              tmdb: 9000 + number,
            },
          },
        };
      }),
      crew: {},
    });
    await mockTmdb(page, pathEquals(`/3/person/${actorTmdbId}`), {
      id: actorTmdbId,
      name: 'Bryan Cranston',
      biography: 'TMDB bio.',
      known_for_department: 'Acting',
      profile_path: '/cranston.jpg',
    });
    await mockTmdb(page, (url) => /^\/3\/tv\/9\d{3}$/.test(url.pathname), {
      ...makeTmdbShow(breakingBad, { posterPath: '/bb-poster.jpg' }),
    });

    await page.goto(`/people/${actorSlug}`);

    const castRegion = page.getByRole('region', { name: 'Cast' });
    const track = castRegion.locator('.carousel-track');
    await expect(castRegion.getByRole('link')).toHaveCount(20);
    await expect(castRegion.getByText('Credit Role 1', { exact: true })).toBeVisible();
    await expect(castRegion.getByText('Credit Role 21', { exact: true })).toHaveCount(0);

    await track.evaluate((element) => {
      element.scrollTo({ left: element.scrollWidth, behavior: 'instant' });
    });
    await expect(castRegion.getByRole('link')).toHaveCount(40);

    await track.evaluate((element) => {
      element.scrollTo({ left: element.scrollWidth, behavior: 'instant' });
    });
    await expect(castRegion.getByRole('link')).toHaveCount(creditCount);
    await expect(castRegion.locator('.load-more-sentinel')).toHaveCount(0);
  });
});
