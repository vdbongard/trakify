import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { RouterLink } from '@angular/router';
import { EpisodeStillComponent, resetPaintedStills } from './episode-still.component';
import { provideRouter } from '@angular/router';
import type { TmdbEpisode } from '@type/Tmdb';

describe('EpisodeStillComponent', () => {
  let fixture: ComponentFixture<EpisodeStillComponent>;
  let nativeElement: HTMLElement;

  beforeEach(async () => {
    resetPaintedStills();
    await TestBed.configureTestingModule({
      imports: [EpisodeStillComponent],
      providers: [provideRouter([])],
    }).compileComponents();

    fixture = TestBed.createComponent(EpisodeStillComponent);
    nativeElement = fixture.nativeElement as HTMLElement;
    await fixture.whenStable();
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
