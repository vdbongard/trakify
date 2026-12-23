import { Observable, ReplaySubject } from 'rxjs';
import { EPISODE_BATCH_WINDOW_MS } from '@constants';
import type { CustomEpisode } from '@type/Episode';

export class EpisodeBatchQueue<T> {
  private pending: PendingEpisodeBatch<T> | undefined;

  constructor(private readonly send: (entries: CustomEpisode[]) => Observable<T>) {}

  add(entry: CustomEpisode): Observable<T> {
    const batch = this.pending ?? this.startBatch();
    batch.entries.push(entry);
    clearTimeout(batch.timer);
    batch.timer = setTimeout(() => this.flush(), EPISODE_BATCH_WINDOW_MS);
    return batch.result.asObservable();
  }

  flush(): void {
    const batch = this.pending;
    if (!batch) return;
    this.pending = undefined;
    clearTimeout(batch.timer);
    this.send(batch.entries).subscribe({
      next: (response) => {
        batch.result.next(response);
        batch.result.complete();
      },
      error: (error: unknown) => batch.result.error(error),
    });
  }

  private startBatch(): PendingEpisodeBatch<T> {
    const batch: PendingEpisodeBatch<T> = { entries: [], result: new ReplaySubject<T>(1) };
    this.pending = batch;
    return batch;
  }
}

interface PendingEpisodeBatch<T> {
  entries: CustomEpisode[];
  result: ReplaySubject<T>;
  timer?: ReturnType<typeof setTimeout>;
}
