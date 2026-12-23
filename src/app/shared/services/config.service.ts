import { computed, effect, Injectable } from '@angular/core';
import { defaultConfig } from '../default-config';
import { LocalStorage, Theme } from '@type/Enum';
import type { Config } from '@type/Config';
import { LanguageShort } from '@type/Config';
import { DARK_THEME_COLOR, LIGHT_THEME_COLOR } from '@constants';
import { createLocalStorageObjectSignal } from '@helper/localStorageSignal';

@Injectable({
  providedIn: 'root',
})
export class ConfigService {
  config = createLocalStorageObjectSignal<Config>(LocalStorage.CONFIG, defaultConfig());

  private readonly theme = computed(() => this.config.signal().theme);
  private readonly rippleEffect = computed(() => this.config.signal().rippleEffect);
  private readonly preventOverscroll = computed(() => this.config.signal().preventOverscroll);

  readonly syncTheme = effect((onCleanup) => {
    const selectedTheme = this.theme();

    if (selectedTheme !== Theme.SYSTEM) {
      this.applyTheme(selectedTheme, selectedTheme);
      return;
    }

    const mediaQuery = window.matchMedia?.('(prefers-color-scheme: dark)');
    const applySystem = (isDark: boolean): void => {
      this.applyTheme(Theme.SYSTEM, isDark ? Theme.DARK : Theme.LIGHT);
    };

    applySystem(mediaQuery?.matches ?? false);
    if (!mediaQuery) {
      return;
    }

    const onChange = (event: MediaQueryListEvent): void => {
      applySystem(event.matches);
    };
    mediaQuery.addEventListener('change', onChange);
    onCleanup(() => mediaQuery.removeEventListener('change', onChange));
  });

  readonly syncRippleEffect = effect(() => {
    this.applyRippleEffect(this.rippleEffect());
  });

  readonly syncPreventOverscroll = effect(() => {
    this.applyPreventOverscroll(this.preventOverscroll());
  });

  setTheme(theme: Theme): void {
    this.config.signal().theme = theme;
    this.config.sync();
    this.applyTheme(theme, this.resolveActiveTheme(theme));
  }

  setLanguage(language: LanguageShort): void {
    this.config.signal().language = language;
    this.config.sync();
  }

  setViewTransitions(enabled: boolean): void {
    this.config.signal().viewTransitions = enabled;
    this.config.sync();
  }

  setRippleEffect(enabled: boolean): void {
    this.config.signal().rippleEffect = enabled;
    this.config.sync();
    this.applyRippleEffect(enabled);
  }

  setPreventOverscroll(enabled: boolean): void {
    this.config.signal().preventOverscroll = enabled;
    this.config.sync();
    this.applyPreventOverscroll(enabled);
  }

  private applyRippleEffect(enabled: boolean): void {
    document.documentElement.classList.toggle('no-ripple', !enabled);
  }

  private applyPreventOverscroll(enabled: boolean): void {
    document.documentElement.classList.toggle('allow-overscroll', !enabled);
  }

  private resolveActiveTheme(theme: Theme): Theme.LIGHT | Theme.DARK {
    if (theme !== Theme.SYSTEM) {
      return theme;
    }
    return window.matchMedia?.('(prefers-color-scheme: dark)').matches ? Theme.DARK : Theme.LIGHT;
  }

  private applyTheme(selectedTheme: Theme, resolvedTheme: Theme.LIGHT | Theme.DARK): void {
    document.documentElement.classList.remove(Theme.LIGHT);
    document.documentElement.classList.remove(Theme.DARK);
    document.documentElement.classList.add(resolvedTheme);

    const metas = document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]');
    if (metas.length === 0) {
      return;
    }

    const styles = getComputedStyle(document.documentElement);
    const readSurface = (scheme: Theme.LIGHT | Theme.DARK): string => {
      const cssVariable = scheme === Theme.DARK ? '--mat-sys-neutral-4' : '--mat-sys-neutral-99';
      return (
        styles.getPropertyValue(cssVariable).trim() ||
        (scheme === Theme.DARK ? DARK_THEME_COLOR : LIGHT_THEME_COLOR)
      );
    };

    if (selectedTheme !== Theme.SYSTEM) {
      const color = readSurface(resolvedTheme);
      metas.forEach((meta) => meta.setAttribute('content', color));
      return;
    }

    const lightColor = readSurface(Theme.LIGHT);
    const darkColor = readSurface(Theme.DARK);
    const activeColor = resolvedTheme === Theme.DARK ? darkColor : lightColor;

    metas.forEach((meta) => {
      if (meta.media.includes('prefers-color-scheme: light')) {
        meta.setAttribute('content', lightColor);
      } else if (meta.media.includes('prefers-color-scheme: dark')) {
        meta.setAttribute('content', darkColor);
      } else {
        meta.setAttribute('content', activeColor);
      }
    });
  }
}
