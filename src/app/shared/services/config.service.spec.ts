import { TestBed } from '@angular/core/testing';
import { ConfigService } from './config.service';
import { LocalStorage, Theme } from '@type/Enum';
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
});
