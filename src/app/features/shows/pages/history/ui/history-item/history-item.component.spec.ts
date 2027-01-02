import { ComponentFixture, TestBed } from '@angular/core/testing';
import { signal, WritableSignal } from '@angular/core';
import { HistoryItemComponent } from './history-item.component';
import { TranslationService } from '@core/data/translations/translation.service';
import type { Translation } from '@type/trakt/common';
import type { HistoryPlay } from '@type/trakt/show';
import type { TmdbEpisode } from '@type/tmdb/episode';
import type { TmdbShow } from '@type/tmdb/show';

const play: HistoryPlay = {
  action: 'watch',
  episode: { ids: { trakt: 10, tmdb: 42 }, number: 5, season: 2, title: 'Breakage' },
  id: 99,
  show: {
    ids: { trakt: 1, slug: 'breaking-bad', tmdb: 1399 },
    title: 'Breaking Bad',
    year: 2008,
  },
  type: 'episode',
  watched_at: new Date(2026, 9, 15, 20, 15).toISOString(),
};

const tmdbEpisode: TmdbEpisode = {
  id: 42,
  name: 'Breakage',
  still_path: '/still.jpg',
} as TmdbEpisode;

function thumbnailImage(fixture: ComponentFixture<HistoryItemComponent>): HTMLImageElement {
  return fixture.nativeElement.querySelector('img.artwork-image');
}

function artworkPriority(fixture: ComponentFixture<HistoryItemComponent>): string {
  return thumbnailImage(fixture).fetchPriority;
}

function transitionName(fixture: ComponentFixture<HistoryItemComponent>): string {
  return thumbnailImage(fixture).style.getPropertyValue('view-transition-name');
}

function renderRow(index: number): ComponentFixture<HistoryItemComponent> {
  const fixture = TestBed.createComponent(HistoryItemComponent);
  fixture.componentRef.setInput('play', play);
  fixture.componentRef.setInput('tmdbEpisode', tmdbEpisode);
  fixture.componentRef.setInput('index', index);
  fixture.detectChanges();
  return fixture;
}

describe('HistoryItemComponent', () => {
  let fixture: ComponentFixture<HistoryItemComponent>;
  let showTranslation: WritableSignal<Translation | undefined>;
  let episodeTranslation: WritableSignal<Translation | undefined>;

  beforeEach(async () => {
    showTranslation = signal<Translation | undefined>(undefined);
    episodeTranslation = signal<Translation | undefined>(undefined);

    await TestBed.configureTestingModule({
      providers: [
        {
          provide: TranslationService,
          useValue: {
            getShowTranslation: (): Translation | undefined => showTranslation(),
            getEpisodeTranslation: (): Translation | undefined => episodeTranslation(),
          },
        },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(HistoryItemComponent);
    fixture.componentRef.setInput('play', play);
    fixture.detectChanges();
  });

  it('falls back to the Trakt titles while TMDB resolves', () => {
    expect(fixture.nativeElement.querySelector('.show-title').textContent.trim()).toBe(
      'Breaking Bad',
    );
    expect(fixture.nativeElement.querySelector('.episode-label').textContent).toContain(
      'S02E05 Breakage',
    );
  });

  it("titles the row in the viewer's language", () => {
    showTranslation.set({ title: 'Breaking Bad (DE)' });
    episodeTranslation.set({ title: 'Bruch (DE)' });
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('.show-title').textContent.trim()).toBe(
      'Breaking Bad (DE)',
    );
    expect(fixture.nativeElement.querySelector('.episode-label').textContent).toContain(
      'S02E05 Bruch (DE)',
    );
  });

  it('shows the local time of the Play', () => {
    expect(fixture.nativeElement.querySelector('time.watched-at').textContent.trim()).toBe('20:15');
  });

  it('renders the Episode still', () => {
    fixture.componentRef.setInput('tmdbEpisode', tmdbEpisode);
    fixture.detectChanges();

    expect(thumbnailImage(fixture).getAttribute('alt')).toBe('Breakage');
    expect(thumbnailImage(fixture).getAttribute('src')).toContain('/still.jpg');
  });

  it('holds the placeholder rather than the Show poster while the still is unknown', () => {
    fixture.componentRef.setInput('tmdbShow', {
      id: 1399,
      name: 'Breaking Bad',
      poster_path: '/poster.jpg',
    } as TmdbShow);
    fixture.detectChanges();

    expect(thumbnailImage(fixture)).toBeNull();
    expect(fixture.nativeElement.querySelector('.artwork-placeholder')).not.toBeNull();
  });

  it('shows the Trakify fallback image when the episode has no still', () => {
    fixture.componentRef.setInput('tmdbEpisode', { ...tmdbEpisode, still_path: null });
    fixture.detectChanges();

    expect(thumbnailImage(fixture).getAttribute('src')).toBe('/still.png');
  });

  it('asks the browser to prioritise the artwork of the first Plays', () => {
    expect(artworkPriority(renderRow(0))).toBe('high');
  });

  it('leaves the artwork of later Plays to load as usual', () => {
    expect(artworkPriority(renderRow(5))).toBe('auto');
  });

  it('keeps that choice when a refetch shifts the Play down the list', () => {
    const row = renderRow(0);

    row.componentRef.setInput('index', 5);
    row.detectChanges();

    expect(artworkPriority(row)).toBe('high');
  });

  it('names the artwork for the view transition to the Episode page', () => {
    const row = renderRow(0);

    row.componentInstance.prepareViewTransition();

    expect(transitionName(row)).toBe('episode-still');
  });

  it('clears the name again', () => {
    const row = renderRow(0);
    row.componentInstance.prepareViewTransition();

    row.componentInstance.clearViewTransition();

    expect(transitionName(row)).toBe('');
  });
});
