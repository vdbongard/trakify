import { ComponentFixture, TestBed } from '@angular/core/testing';
import { EpisodeCountComponent } from './episode-count.component';
import type { ShowProgressSummary } from '@type/ShowProgress';
import type { EpisodeFull } from '@type/Trakt';

describe('EpisodeCountComponent', () => {
  let fixture: ComponentFixture<EpisodeCountComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [EpisodeCountComponent],
    }).compileComponents();

    fixture = TestBed.createComponent(EpisodeCountComponent);
    fixture.detectChanges();
  });

  it('should use the singular label when an unseen show has one episode', async () => {
    setInputs({ progress: progressView({ completed: 0, aired: 1 }), episodes: 1 });
    await fixture.whenStable();
    expect(text()).toBe('1 episode');
  });

  it('should hide the total episode count when all overview episodes have been seen', async () => {
    setInputs({ progress: progressView({ completed: 5, aired: 5 }), episodes: 5 });
    await fixture.whenStable();
    expect(text()).toBe('');
  });

  it('should stay empty without progress and a known episode count', async () => {
    setInputs({});
    await fixture.whenStable();
    expect(text()).toBe('');
  });

  function setInputs(inputs: {
    progress?: ShowProgressSummary;
    episodes?: number;
    withDividerLeft?: boolean;
    withDividerRight?: boolean;
  }): void {
    if (inputs.progress !== undefined) fixture.componentRef.setInput('progress', inputs.progress);
    if (inputs.episodes !== undefined) fixture.componentRef.setInput('episodes', inputs.episodes);
    fixture.componentRef.setInput('withDividerLeft', inputs.withDividerLeft ?? false);
    fixture.componentRef.setInput('withDividerRight', inputs.withDividerRight ?? false);
  }

  function text(): string {
    return fixture.nativeElement.textContent.trim().replace(/\s+/g, ' ');
  }
});

function progressView(
  values: { aired: number; completed: number },
  nextEpisodeState: 'episode' | 'unknown' = 'episode',
): ShowProgressSummary {
  const nextEpisode: ShowProgressSummary['nextEpisode'] =
    nextEpisodeState === 'unknown'
      ? { state: 'unknown' }
      : { state: 'episode', episode: { season: 1, number: 1, title: 'Episode 1' } as EpisodeFull };
  return {
    aired: values.aired,
    completed: values.completed,
    remaining: Math.max(0, values.aired - values.completed),
    nextEpisode,
    seasons: new Map(),
    tmdbSeason: undefined,
  };
}
