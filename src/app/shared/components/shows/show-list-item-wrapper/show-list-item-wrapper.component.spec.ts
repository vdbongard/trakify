import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { page } from 'vitest/browser';
import { ShowListItemWrapperComponent } from './show-list-item-wrapper.component';
import { mockShowInfo } from '@shared/mocks/mockShowInfo';
import { mockShow } from '@shared/mocks/mockShow';
import { provideRouter } from '@angular/router';
import type { ShowInfo } from '@type/Show';
import type { EpisodeFull } from '@type/trakt/episode';
import {
  SHOW_LIST_CONTEXT,
  type ShowListContext,
  type ShowListDisplayOptions,
} from '../show-list.context';

function createContext(display: ShowListDisplayOptions = {}): ShowListContext {
  return {
    display: signal(display),
    isLoggedIn: signal(false),
    menu: signal(undefined),
    emitAddFavorite: (): void => {},
    emitRemoveFavorite: (): void => {},
    emitAdd: (): void => {},
    emitRemove: (): void => {},
  };
}

describe('ShowListItemWrapperComponent', () => {
  let fixture: ComponentFixture<ShowListItemWrapperComponent>;

  function createComponent(overrides?: {
    showInfo?: ShowInfo;
    linkToEpisode?: boolean;
    index?: number;
  }): void {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        {
          provide: SHOW_LIST_CONTEXT,
          useValue: createContext({ linkToEpisode: overrides?.linkToEpisode }),
        },
      ],
    });
    fixture = TestBed.createComponent(ShowListItemWrapperComponent);
    fixture.componentRef.setInput('showInfo', overrides?.showInfo ?? mockShowInfo);
    if (overrides?.index !== undefined) {
      fixture.componentRef.setInput('index', overrides.index);
    }
    fixture.detectChanges();
  }

  it('should create', () => {
    createComponent();
    expect(fixture.componentInstance).toBeTruthy();
  });

  it('should render link to show page', () => {
    createComponent();
    const link = fixture.nativeElement.querySelector('a');
    expect(link).toBeTruthy();
    expect(link.getAttribute('href')).toBe('/shows/s/test-show');
  });

  it('should render link to episode when linkToEpisode and nextEpisode are set', () => {
    const showInfo: ShowInfo = {
      show: mockShow,
      nextEpisode: {
        season: 2,
        number: 8,
        title: 'Ep 8',
        ids: { trakt: 1, tmdb: 1, tvdb: 1, tvrage: 1 },
        first_aired: null,
      } as unknown as EpisodeFull,
    };
    createComponent({ showInfo, linkToEpisode: true });
    const link = fixture.nativeElement.querySelector('a');
    expect(link.getAttribute('href')).toBe('/shows/s/test-show/season/2');
  });

  it('should render show-list-item child component', () => {
    createComponent();
    const child = fixture.nativeElement.querySelector('t-show-list-item');
    expect(child).toBeTruthy();
  });

  it('uses default cursor on the row and pointer cursor only on poster and title text', async () => {
    createComponent();

    const link = fixture.nativeElement.querySelector('a.show-link') as HTMLElement;
    const row = fixture.nativeElement.querySelector('.show-list-row') as HTMLElement;
    const poster = fixture.nativeElement.querySelector(
      '.artwork-image, .artwork-placeholder',
    ) as HTMLElement;
    const title = fixture.nativeElement.querySelector('h2.title') as HTMLElement;
    const subtitle = fixture.nativeElement.querySelector('.top-subtitle') as HTMLElement;

    expect(getComputedStyle(link).cursor).toBe('default');
    expect(getComputedStyle(row).cursor).toBe('default');
    expect(getComputedStyle(subtitle).cursor).toBe('default');
    expect(getComputedStyle(poster).cursor).toBe('pointer');
    expect(getComputedStyle(title).cursor).toBe('pointer');

    await page.elementLocator(title).hover();
    expect(getComputedStyle(title).cursor).toBe('pointer');
  });

  it('applies content-visibility deferral only to below-the-fold rows unless disabled', () => {
    createComponent({ index: 0 });
    expect(fixture.nativeElement.querySelector('a.show-link.deferred-row')).toBeNull();

    fixture.componentRef.setInput('index', 5);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('a.show-link.deferred-row')).toBeNull();

    fixture.componentRef.setInput('index', 6);
    fixture.detectChanges();
    const deferredLink = fixture.nativeElement.querySelector(
      'a.show-link.deferred-row',
    ) as HTMLElement | null;
    expect(deferredLink).toBeTruthy();
    expect(getComputedStyle(deferredLink!).contentVisibility).toBe('auto');

    fixture.componentRef.setInput('disableDeferral', true);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('a.show-link.deferred-row')).toBeNull();
  });

  it('matches deferred row intrinsic block size to the responsive poster height', async () => {
    createComponent({ index: 6 });
    const deferredLink = fixture.nativeElement.querySelector(
      'a.show-link.deferred-row',
    ) as HTMLElement;
    const initialWidth = window.innerWidth;
    const initialHeight = window.innerHeight;

    try {
      await page.viewport(390, 844);
      expect(getComputedStyle(deferredLink).containIntrinsicBlockSize).toBe('auto 132.8px');

      await page.viewport(768, 1024);
      expect(getComputedStyle(deferredLink).containIntrinsicBlockSize).toBe('auto 216px');

      await page.viewport(1280, 800);
      expect(getComputedStyle(deferredLink).containIntrinsicBlockSize).toBe('auto 264px');
    } finally {
      await page.viewport(initialWidth, initialHeight);
    }
  });
});
