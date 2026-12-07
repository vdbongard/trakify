import { TestBed } from '@angular/core/testing';
import { ConfigService } from './config.service';
import { LocalStorage, Sort, Theme } from '@type/Enum';
import { LanguageShort } from '@type/Config';
import { defaultConfig } from '../default-config';

describe('ConfigService', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    localStorage.clear();
  });

  function createService(): ConfigService {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({});
    return TestBed.inject(ConfigService);
  }

  it('initializes with default config and persists it to localStorage', () => {
    const service = createService();

    expect(service.config.s()).toEqual(defaultConfig());
    expect(JSON.parse(localStorage.getItem(LocalStorage.CONFIG) ?? 'null')).toEqual(
      defaultConfig(),
    );
  });

  it('hydrates stored config and deep-merges missing default fields', () => {
    localStorage.setItem(
      LocalStorage.CONFIG,
      JSON.stringify({
        language: LanguageShort.DE_DE,
        theme: Theme.DARK,
        lastFetchedAt: { sync: '2026-04-01T12:00:00.000Z' },
      }),
    );

    const service = createService();
    const config = service.config.s();

    expect(config.language).toBe(LanguageShort.DE_DE);
    expect(config.theme).toBe(Theme.DARK);
    expect(config.lastFetchedAt.sync).toBe('2026-04-01T12:00:00.000Z');
    expect(config.lastFetchedAt.progress).toBeNull();
    expect(config.sort).toEqual(defaultConfig().sort);
    expect(config.filters).toEqual(defaultConfig().filters);
    expect(JSON.parse(localStorage.getItem(LocalStorage.CONFIG) ?? 'null')).toEqual(config);
  });

  it('falls back to default config when stored JSON is malformed', () => {
    localStorage.setItem(LocalStorage.CONFIG, '{not-valid-json');

    const service = createService();

    expect(service.config.s()).toEqual(defaultConfig());
  });

  it('updates theme class and persists theme when synced', () => {
    const service = createService();
    const addSpy = vi.spyOn(document.documentElement.classList, 'add');
    const removeSpy = vi.spyOn(document.documentElement.classList, 'remove');

    service.setTheme(Theme.DARK);
    service.config.sync();

    expect(service.config.s().theme).toBe(Theme.DARK);
    expect(addSpy).toHaveBeenCalledWith(Theme.DARK);
    expect(removeSpy).toHaveBeenCalledWith(Theme.LIGHT);
    expect(removeSpy).toHaveBeenCalledWith(Theme.DARK);
    expect(JSON.parse(localStorage.getItem(LocalStorage.CONFIG) ?? '{}').theme).toBe(Theme.DARK);
  });

  it('updates and persists language', () => {
    const service = createService();

    service.setLanguage(LanguageShort.DE_DE);

    expect(service.config.s().language).toBe(LanguageShort.DE_DE);
    expect(JSON.parse(localStorage.getItem(LocalStorage.CONFIG) ?? '{}').language).toBe(
      LanguageShort.DE_DE,
    );
  });

  it('persists mutated sort, filters, and lastFetchedAt on sync', () => {
    const service = createService();
    const previousRef = service.config.s();

    service.config.s().sort.by = Sort.NEWEST_EPISODE;
    service.config.s().filters[0].value = false;
    service.config.s().lastFetchedAt.sync = '2026-05-01T00:00:00.000Z';
    service.config.sync();

    expect(service.config.s()).not.toBe(previousRef);
    const persisted = JSON.parse(localStorage.getItem(LocalStorage.CONFIG) ?? '{}');
    expect(persisted.sort.by).toBe(Sort.NEWEST_EPISODE);
    expect(persisted.filters[0].value).toBe(false);
    expect(persisted.lastFetchedAt.sync).toBe('2026-05-01T00:00:00.000Z');
  });
});
