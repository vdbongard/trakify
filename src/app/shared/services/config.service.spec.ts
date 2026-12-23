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
    document.documentElement.classList.remove(
      Theme.LIGHT,
      Theme.DARK,
      'no-ripple',
      'allow-overscroll',
    );
    document.documentElement.style.removeProperty('--mat-sys-neutral-99');
    document.documentElement.style.removeProperty('--mat-sys-neutral-4');
    document.querySelectorAll('meta[name="theme-color"]').forEach((meta) => meta.remove());
    vi.restoreAllMocks();
  });

  function installThemeColorMetas(options?: { lightCss?: string; darkCss?: string }): {
    lightMeta: HTMLMetaElement;
    darkMeta: HTMLMetaElement;
  } {
    if (options?.lightCss) {
      document.documentElement.style.setProperty('--mat-sys-neutral-99', options.lightCss);
    }
    if (options?.darkCss) {
      document.documentElement.style.setProperty('--mat-sys-neutral-4', options.darkCss);
    }

    const lightMeta = document.createElement('meta');
    lightMeta.name = 'theme-color';
    lightMeta.media = '(prefers-color-scheme: light)';
    lightMeta.content = '#f6fef7';

    const darkMeta = document.createElement('meta');
    darkMeta.name = 'theme-color';
    darkMeta.media = '(prefers-color-scheme: dark)';
    darkMeta.content = '#08100c';

    document.head.append(lightMeta, darkMeta);
    return { lightMeta, darkMeta };
  }

  function createService(): ConfigService {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({});
    return TestBed.inject(ConfigService);
  }

  it('initializes with default config and persists it to localStorage', () => {
    const service = createService();

    expect(service.config.signal()).toEqual(defaultConfig());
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
    const config = service.config.signal();

    expect(config.language).toBe(LanguageShort.DE_DE);
    expect(config.theme).toBe(Theme.DARK);
    expect(config.lastFetchedAt.sync).toBe('2026-04-01T12:00:00.000Z');
    expect(config.lastFetchedAt.progress).toBeNull();
    expect(config.viewTransitions).toBe(true);
    expect(config.rippleEffect).toBe(true);
    expect(config.preventOverscroll).toBe(true);
    expect(config.sort).toEqual(defaultConfig().sort);
    expect(config.filters).toEqual(defaultConfig().filters);
    expect(JSON.parse(localStorage.getItem(LocalStorage.CONFIG) ?? 'null')).toEqual(config);
  });

  it('falls back to default config when stored JSON is malformed', () => {
    localStorage.setItem(LocalStorage.CONFIG, '{not-valid-json');

    const service = createService();

    expect(service.config.signal()).toEqual(defaultConfig());
  });

  it('updates theme class and persists theme automatically', () => {
    const service = createService();
    const addSpy = vi.spyOn(document.documentElement.classList, 'add');
    const removeSpy = vi.spyOn(document.documentElement.classList, 'remove');

    service.setTheme(Theme.DARK);

    expect(service.config.signal().theme).toBe(Theme.DARK);
    expect(addSpy).toHaveBeenCalledWith(Theme.DARK);
    expect(removeSpy).toHaveBeenCalledWith(Theme.LIGHT);
    expect(removeSpy).toHaveBeenCalledWith(Theme.DARK);
    expect(JSON.parse(localStorage.getItem(LocalStorage.CONFIG) ?? '{}').theme).toBe(Theme.DARK);
  });

  it('updates and persists language', () => {
    const service = createService();

    service.setLanguage(LanguageShort.DE_DE);

    expect(service.config.signal().language).toBe(LanguageShort.DE_DE);
    expect(JSON.parse(localStorage.getItem(LocalStorage.CONFIG) ?? '{}').language).toBe(
      LanguageShort.DE_DE,
    );
  });

  it('updates and persists viewTransitions', () => {
    const service = createService();

    expect(service.config.signal().viewTransitions).toBe(true);

    service.setViewTransitions(false);
    expect(service.config.signal().viewTransitions).toBe(false);
    expect(JSON.parse(localStorage.getItem(LocalStorage.CONFIG) ?? '{}').viewTransitions).toBe(
      false,
    );

    service.setViewTransitions(true);
    expect(service.config.signal().viewTransitions).toBe(true);
    expect(JSON.parse(localStorage.getItem(LocalStorage.CONFIG) ?? '{}').viewTransitions).toBe(
      true,
    );
  });

  it('updates and persists rippleEffect and toggles the no-ripple root class', () => {
    const service = createService();
    TestBed.tick();

    expect(service.config.signal().rippleEffect).toBe(true);
    expect(document.documentElement.classList.contains('no-ripple')).toBe(false);

    service.setRippleEffect(false);
    expect(service.config.signal().rippleEffect).toBe(false);
    expect(document.documentElement.classList.contains('no-ripple')).toBe(true);
    expect(JSON.parse(localStorage.getItem(LocalStorage.CONFIG) ?? '{}').rippleEffect).toBe(false);

    service.setRippleEffect(true);
    expect(service.config.signal().rippleEffect).toBe(true);
    expect(document.documentElement.classList.contains('no-ripple')).toBe(false);
    expect(JSON.parse(localStorage.getItem(LocalStorage.CONFIG) ?? '{}').rippleEffect).toBe(true);
  });

  it('updates and persists preventOverscroll and toggles the allow-overscroll root class', () => {
    const service = createService();
    TestBed.tick();

    expect(service.config.signal().preventOverscroll).toBe(true);
    expect(document.documentElement.classList.contains('allow-overscroll')).toBe(false);

    service.setPreventOverscroll(false);
    expect(service.config.signal().preventOverscroll).toBe(false);
    expect(document.documentElement.classList.contains('allow-overscroll')).toBe(true);
    expect(JSON.parse(localStorage.getItem(LocalStorage.CONFIG) ?? '{}').preventOverscroll).toBe(
      false,
    );

    service.setPreventOverscroll(true);
    expect(service.config.signal().preventOverscroll).toBe(true);
    expect(document.documentElement.classList.contains('allow-overscroll')).toBe(false);
    expect(JSON.parse(localStorage.getItem(LocalStorage.CONFIG) ?? '{}').preventOverscroll).toBe(
      true,
    );
  });

  it('persists mutated sort, filters, and lastFetchedAt on sync', () => {
    const service = createService();
    const previousReference = service.config.signal();

    service.config.signal().sort.by = Sort.NEWEST_EPISODE;
    service.config.signal().filters[0].value = false;
    service.config.signal().lastFetchedAt.sync = '2026-05-01T00:00:00.000Z';
    service.config.sync();

    expect(service.config.signal()).not.toBe(previousReference);
    const persisted = JSON.parse(localStorage.getItem(LocalStorage.CONFIG) ?? '{}');
    expect(persisted.sort.by).toBe(Sort.NEWEST_EPISODE);
    expect(persisted.filters[0].value).toBe(false);
    expect(persisted.lastFetchedAt.sync).toBe('2026-05-01T00:00:00.000Z');
  });

  it('reads CSS surface variables when defined and falls back to default surface hex colors when unset', () => {
    const { lightMeta, darkMeta } = installThemeColorMetas({
      lightCss: '#eef9f0',
      darkCss: '#0b140f',
    });
    const service = createService();

    service.setTheme(Theme.DARK);
    expect(lightMeta.content).toBe('#0b140f');
    expect(darkMeta.content).toBe('#0b140f');

    service.setTheme(Theme.LIGHT);
    expect(lightMeta.content).toBe('#eef9f0');
    expect(darkMeta.content).toBe('#eef9f0');

    document.documentElement.style.removeProperty('--mat-sys-neutral-99');
    document.documentElement.style.removeProperty('--mat-sys-neutral-4');

    service.setTheme(Theme.SYSTEM);
    expect(lightMeta.content).toBe('#f6fef7');
    expect(darkMeta.content).toBe('#08100c');
  });

  it('tracks OS color-scheme changes in System mode, ignores unrelated config syncs, and detaches on explicit theme', () => {
    const { lightMeta, darkMeta } = installThemeColorMetas();
    let matches = false;
    const listeners = new Set<(event: MediaQueryListEvent) => void>();
    const addListenerSpy = vi.fn(
      (_type: string, listener: (event: MediaQueryListEvent) => void) => {
        listeners.add(listener);
      },
    );
    const removeListenerSpy = vi.fn(
      (_type: string, listener: (event: MediaQueryListEvent) => void) => {
        listeners.delete(listener);
      },
    );

    vi.spyOn(window, 'matchMedia').mockImplementation(
      (query: string) =>
        ({
          matches,
          media: query,
          addEventListener: addListenerSpy,
          removeEventListener: removeListenerSpy,
        }) as unknown as MediaQueryList,
    );

    const service = createService();
    TestBed.tick();

    expect(document.documentElement.classList.contains(Theme.LIGHT)).toBe(true);
    expect(lightMeta.content).toBe('#f6fef7');
    expect(darkMeta.content).toBe('#08100c');
    expect(addListenerSpy).toHaveBeenCalledTimes(1);

    // Unrelated config sync should not tear down or re-attach the OS scheme listener.
    service.setLanguage(LanguageShort.DE_DE);
    TestBed.tick();
    expect(addListenerSpy).toHaveBeenCalledTimes(1);
    expect(removeListenerSpy).not.toHaveBeenCalled();

    matches = true;
    for (const listener of listeners) {
      listener(new MediaQueryListEvent('change', { matches: true }));
    }
    expect(document.documentElement.classList.contains(Theme.DARK)).toBe(true);

    service.setTheme(Theme.LIGHT);
    TestBed.tick();

    expect(document.documentElement.classList.contains(Theme.LIGHT)).toBe(true);
    expect(lightMeta.content).toBe('#f6fef7');
    expect(darkMeta.content).toBe('#f6fef7');
    expect(listeners.size).toBe(0);
  });
});
