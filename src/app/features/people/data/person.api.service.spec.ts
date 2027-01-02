import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideTanStackQuery, QueryClient } from '@tanstack/angular-query';
import { resetRateLimit } from '@core/http/rate-limit';
import { ConfigService } from '@core/config/config.service';
import type { TmdbPerson } from '@type/tmdb/person';
import type { PersonFull, PersonShowCredits } from '@type/trakt/person';
import { PersonApiService } from './person.api.service';

describe('PersonApiService', () => {
  let service: PersonApiService;
  let httpMock: HttpTestingController;
  let queryClient: QueryClient;

  beforeEach(() => {
    resetRateLimit();
    queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideTanStackQuery(() => queryClient),
        {
          provide: ConfigService,
          useValue: { config: { signal: (): { language: string } => ({ language: 'de-DE' }) } },
        },
      ],
    });
    service = TestBed.inject(PersonApiService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('fetches full Trakt person details in Tier 3 (non-persisted)', async () => {
    const options = service.personQueryOptions('zoe-saldana');
    expect(options.meta).toBeUndefined();

    const promise = queryClient.fetchQuery(options);
    const request = httpMock.expectOne('https://api.trakt.tv/people/zoe-saldana?extended=full');
    const payload: PersonFull = {
      name: 'Zoe Saldaña',
      ids: { trakt: 100, slug: 'zoe-saldana', imdb: 'nm0757855', tmdb: 8691 },
      biography: 'English bio.',
      birthday: '1978-06-19',
    };
    request.flush(payload);

    await expect(promise).resolves.toEqual(payload);
  });

  it('fetches Trakt person show credits', async () => {
    const promise = queryClient.fetchQuery(service.personShowsQueryOptions('zoe-saldana'));
    const request = httpMock.expectOne('https://api.trakt.tv/people/zoe-saldana/shows');
    const payload: PersonShowCredits = {
      cast: [
        {
          character: 'Joe McNamara',
          episode_count: 16,
          series_regular: true,
          show: {
            title: 'Lioness',
            year: 2023,
            ids: { trakt: 1, slug: 'lioness', tvdb: null, imdb: null, tmdb: 113962 },
          },
        },
      ],
      crew: {},
    };
    request.flush(payload);

    await expect(promise).resolves.toEqual(payload);
  });

  it('resolves a Trakt person from a TMDB id and returns null when none exists', async () => {
    const promise = queryClient.fetchQuery(service.personByTmdbIdQueryOptions(8691));
    const request = httpMock.expectOne('https://api.trakt.tv/search/tmdb/8691?type=person');
    request.flush([
      {
        type: 'person',
        person: {
          name: 'Zoe Saldaña',
          ids: { trakt: 100, slug: 'zoe-saldana', imdb: 'nm0757855', tmdb: 8691 },
        },
      },
    ]);

    const person = await promise;
    expect(person?.ids.slug).toBe('zoe-saldana');

    const emptyPromise = queryClient.fetchQuery(service.personByTmdbIdQueryOptions(999999));
    httpMock.expectOne('https://api.trakt.tv/search/tmdb/999999?type=person').flush([]);
    await expect(emptyPromise).resolves.toBeNull();
  });

  it('falls back to English TMDB biography when localized TMDB biography is empty', async () => {
    const promise = queryClient.fetchQuery(service.tmdbPersonQueryOptions(8691, 'de-DE'));
    await Promise.resolve();

    const localizedRequest = httpMock.expectOne(
      'https://api.themoviedb.org/3/person/8691?append_to_response=external_ids&language=de-DE',
    );
    const localizedPayload: TmdbPerson = {
      id: 8691,
      name: 'Zoe Saldaña',
      biography: '',
      profile_path: '/zoe.jpg',
      known_for_department: 'Acting',
    };
    localizedRequest.flush(localizedPayload);

    await Promise.resolve();
    await Promise.resolve();
    const fallbackRequest = httpMock.expectOne(
      'https://api.themoviedb.org/3/person/8691?append_to_response=external_ids&language=en-US',
    );
    fallbackRequest.flush({
      ...localizedPayload,
      biography: 'English fallback biography.',
    });

    const result = await promise;
    expect(result.biography).toBe('English fallback biography.');
  });

  it('does not issue a fallback request when localized TMDB biography is present', async () => {
    const promise = queryClient.fetchQuery(service.tmdbPersonQueryOptions(8691, 'de-DE'));
    await Promise.resolve();
    httpMock
      .expectOne(
        'https://api.themoviedb.org/3/person/8691?append_to_response=external_ids&language=de-DE',
      )
      .flush({
        id: 8691,
        name: 'Zoe Saldaña',
        biography: 'Deutsche Biografie.',
        profile_path: '/zoe.jpg',
      });

    const result = await promise;
    expect(result.biography).toBe('Deutsche Biografie.');
  });
});
