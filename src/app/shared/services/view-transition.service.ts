import { Injectable, signal } from '@angular/core';

@Injectable({
  providedIn: 'root',
})
export class ViewTransitionService {
  private readonly returningShowSlugState = signal<string | undefined>(undefined);
  readonly returningShowSlug = this.returningShowSlugState.asReadonly();

  private transition?: ViewTransition;
  private active = false;

  get isTransitioning(): boolean {
    return this.active;
  }

  track(transition: ViewTransition, returningShowSlug?: string): void {
    this.transition = transition;
    this.active = true;
    this.returningShowSlugState.set(returningShowSlug);
    void transition.finished
      .catch(() => undefined)
      .finally(() => {
        if (this.transition === transition) {
          this.active = false;
          this.returningShowSlugState.set(undefined);
        }
      });
  }

  async whenFinished(): Promise<void> {
    let current = this.transition;
    while (current) {
      await current.finished.catch(() => undefined);
      if (this.transition === current) return;
      current = this.transition;
    }
  }
}
