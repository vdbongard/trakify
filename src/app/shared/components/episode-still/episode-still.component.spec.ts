import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { RouterLink } from '@angular/router';
import { EpisodeStillComponent } from './episode-still.component';
import { resetPaintedStills } from './episode-still-cache';
import { provideRouter } from '@angular/router';
import type { TmdbEpisode } from '@type/tmdb/episode';

describe('EpisodeStillComponent', () => {
  let component: EpisodeStillComponent;
  let fixture: ComponentFixture<EpisodeStillComponent>;
  let nativeElement: HTMLElement;

  beforeEach(async () => {
    resetPaintedStills();
    await TestBed.configureTestingModule({
      imports: [EpisodeStillComponent],
      providers: [provideRouter([])],
    }).compileComponents();

    fixture = TestBed.createComponent(EpisodeStillComponent);
    component = fixture.componentInstance;
    nativeElement = fixture.nativeElement as HTMLElement;
    await fixture.whenStable();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('should render a lightbox link when the episode has a still path', async () => {
    fixture.componentRef.setInput('tmdbEpisode', tmdbEpisode('/still.jpg'));

    await fixture.whenStable();

    const link = nativeElement.querySelector<HTMLAnchorElement>('a.image-link');
    expect(link?.href).toBe('https://image.tmdb.org/t/p/original/still.jpg');
    expect(link?.getAttribute('data-pswp-width')).toBe('1920');
    expect(link?.getAttribute('data-pswp-height')).toBe('1080');
    expect(image()?.alt).toBe('Episode still');
  });

  it('should render a router link instead of a lightbox link when withLink is true', async () => {
    fixture.componentRef.setInput('tmdbEpisode', tmdbEpisode('/linked.jpg'));
    fixture.componentRef.setInput('withLink', true);
    fixture.componentRef.setInput('episodeLink', '/shows/s/show/season/1/episode/2');

    await fixture.whenStable();

    expect(nativeElement.querySelector('a.still-wrapper')).toBeTruthy();
    expect(nativeElement.querySelector('a.image-link')).toBeFalsy();
    expect(image()?.src).toBe('https://image.tmdb.org/t/p/w780/linked.jpg');
    expect(image()?.srcset).toBe(
      [
        'https://image.tmdb.org/t/p/w300/linked.jpg 300w',
        'https://image.tmdb.org/t/p/w500/linked.jpg 500w',
        'https://image.tmdb.org/t/p/w780/linked.jpg 780w',
        'https://image.tmdb.org/t/p/w1280/linked.jpg 1280w',
      ].join(', '),
    );
    expect(image()?.sizes).toBe('(min-width: 55rem) 53rem, calc(100vw - 2rem)');
    expect(image()?.getAttribute('loading')).toBe('lazy');
    expect(image()?.getAttribute('fetchpriority')).toBeNull();
  });

  it('should load eagerly with high fetchpriority when priority is set', async () => {
    fixture.componentRef.setInput('tmdbEpisode', tmdbEpisode('/hero.jpg'));
    fixture.componentRef.setInput('priority', true);

    await fixture.whenStable();

    expect(image()?.getAttribute('loading')).toBe('eager');
    expect(image()?.getAttribute('fetchpriority')).toBe('high');
  });

  it('should put the Episode the linking view knew on the link to the Episode', async () => {
    fixture.componentRef.setInput('tmdbEpisode', tmdbEpisode('/linked.jpg'));
    fixture.componentRef.setInput('withLink', true);
    fixture.componentRef.setInput('episodeLink', '/shows/s/show/season/1/episode/2');
    const episodeInfo = { show: { title: 'Show' }, tmdbEpisode: tmdbEpisode('/linked.jpg') };
    fixture.componentRef.setInput('episodeInfo', episodeInfo);

    await fixture.whenStable();

    const link = fixture.debugElement.query(By.directive(RouterLink)).injector.get(RouterLink);
    expect(link.state).toMatchObject({ episodeInfo });
  });

  it('should render the fallback still image when the episode has no still path', async () => {
    fixture.componentRef.setInput('tmdbEpisode', tmdbEpisode(null));

    await fixture.whenStable();

    const fallback = nativeElement.querySelector<HTMLImageElement>('img');
    expect(fallback).toBeTruthy();
    expect(fallback?.getAttribute('src')).toBe('/still.png');
    expect(fallback?.alt).toBe('');
    expect(nativeElement.querySelector('a.image-link')).toBeFalsy();
  });

  it('should link to the Episode from the fallback still when withLink is true', async () => {
    fixture.componentRef.setInput('tmdbEpisode', tmdbEpisode(null));
    fixture.componentRef.setInput('withLink', true);
    fixture.componentRef.setInput('episodeLink', '/shows/s/show/season/1/episode/2');

    await fixture.whenStable();

    const link = nativeElement.querySelector<HTMLAnchorElement>('a.still-wrapper');
    expect(link?.getAttribute('href')).toBe('/shows/s/show/season/1/episode/2');
    const fallback = nativeElement.querySelector<HTMLImageElement>('img');
    expect(fallback?.getAttribute('src')).toBe('/still.png');
    expect(fallback?.alt).toBe('Open episode');
    expect(fallback?.closest('a')).toBe(link);
    expect(nativeElement.querySelector('a.image-link')).toBeFalsy();
  });

  it('should name the still for a view transition', async () => {
    fixture.componentRef.setInput('tmdbEpisode', tmdbEpisode('/still.jpg'));
    fixture.componentRef.setInput('transitionName', 'show-breaking-bad1');

    await fixture.whenStable();

    expect(stillWrapperName()).toBe('show-breaking-bad1');
  });

  it('should name the still before its image arrives', async () => {
    fixture.componentRef.setInput('transitionName', 'show-breaking-bad1');

    await fixture.whenStable();

    expect(nativeElement.querySelector('img')).toBeFalsy();
    expect(stillWrapperName()).toBe('show-breaking-bad1');
  });

  it('should render a placeholder while the episode is not loaded', async () => {
    await fixture.whenStable();

    expect(nativeElement.querySelector('div.still-thumbnail')).toBeTruthy();
    expect(nativeElement.querySelector('img')).toBeFalsy();
  });

  it('should keep the placeholder instead of flashing fallback artwork while the still is loading', async () => {
    fixture.componentRef.setInput('hasEpisode', true);
    fixture.componentRef.setInput('isStillLoading', true);
    await fixture.whenStable();

    expect(nativeElement.querySelector('div.still-thumbnail')).toBeTruthy();
    expect(nativeElement.querySelector('img[src="/still.png"]')).toBeFalsy();

    fixture.componentRef.setInput('isStillLoading', false);
    await fixture.whenStable();

    expect(nativeElement.querySelector('img[src="/still.png"]')).toBeTruthy();
  });

  it('should show the still straight away when it is the target of a transition', async () => {
    fixture.componentRef.setInput('tmdbEpisode', tmdbEpisode('/still.jpg'));
    fixture.componentRef.setInput('transitionName', 'episode-still');
    fixture.componentRef.setInput('transitionTarget', true);

    await fixture.whenStable();

    expect(image()?.classList.contains('not-loaded')).toBe(false);
  });

  it('should stand in the artwork the naming view showed, under its own', async () => {
    fixture.componentRef.setInput('tmdbEpisode', tmdbEpisode('/still.jpg'));
    fixture.componentRef.setInput('transitionName', 'episode-still');
    fixture.componentRef.setInput('transitionTarget', true);

    await fixture.whenStable();

    const standIn = nativeElement.querySelector<HTMLImageElement>('img.still-stand-in');
    expect(standIn?.src).toBe('https://image.tmdb.org/t/p/w300/still.jpg');
    expect(getComputedStyle(standIn!).zIndex).toBe('0');
    expect(getComputedStyle(image()!).zIndex).toBe('1');
  });

  it('should stand nothing in for a still that is not named', async () => {
    fixture.componentRef.setInput('tmdbEpisode', tmdbEpisode('/still.jpg'));

    await fixture.whenStable();

    expect(nativeElement.querySelector('img.still-stand-in')).toBeFalsy();
  });

  it('should still fade in a still that keeps its name at rest', async () => {
    fixture.componentRef.setInput('tmdbEpisode', tmdbEpisode('/still.jpg'));
    fixture.componentRef.setInput('transitionName', 'episode-still');

    await fixture.whenStable();

    expect(stillWrapperName()).toBe('episode-still');
    expect(image()?.classList.contains('not-loaded')).toBe(true);
    expect(nativeElement.querySelector('img.still-stand-in')).toBeFalsy();
  });

  it('should reset the loaded state when the still path changes', async () => {
    fixture.componentRef.setInput('tmdbEpisode', tmdbEpisode('/first.jpg'));
    await fixture.whenStable();

    const firstImage = image();
    expect(firstImage).toBeTruthy();
    firstImage?.dispatchEvent(new Event('load'));
    fixture.detectChanges();
    await fixture.whenStable();

    expect(image()?.classList.contains('not-loaded')).toBe(false);

    fixture.componentRef.setInput('tmdbEpisode', tmdbEpisode('/second.jpg'));
    await fixture.whenStable();

    expect(image()?.classList.contains('not-loaded')).toBe(true);
  });

  it('should show a still the app has already painted straight away', async () => {
    fixture.componentRef.setInput('tmdbEpisode', tmdbEpisode('/painted.jpg'));
    await fixture.whenStable();

    image()?.dispatchEvent(new Event('load'));
    fixture.detectChanges();
    await fixture.whenStable();

    const returning = TestBed.createComponent(EpisodeStillComponent);
    returning.componentRef.setInput('tmdbEpisode', tmdbEpisode('/painted.jpg'));
    await returning.whenStable();

    const returningImage = (returning.nativeElement as HTMLElement).querySelector<HTMLImageElement>(
      'img[alt="Episode still"]',
    );
    expect(returningImage?.classList.contains('not-loaded')).toBe(false);
  });

  function image(): HTMLImageElement | null {
    return nativeElement.querySelector('img[alt="Episode still"]');
  }

  function stillWrapperName(): string {
    return (
      nativeElement
        .querySelector<HTMLElement>('.still-wrapper')
        ?.style.getPropertyValue('view-transition-name') ?? ''
    );
  }
});

function tmdbEpisode(stillPath: string | null): TmdbEpisode {
  return {
    air_date: '2020-01-01',
    episode_number: 1,
    id: 1,
    name: 'Episode 1',
    season_number: 1,
    still_path: stillPath,
  };
}
