import { Injectable } from '@angular/core';

@Injectable({
  providedIn: 'root',
})
export class ViewTransitionService {
  private transition?: ViewTransition;
  private active = false;

  get isTransitioning(): boolean {
    return this.active;
  }

  track(transition: ViewTransition): void {
    this.transition = transition;
    this.active = true;
    void transition.finished
      .catch(() => undefined)
      .finally(() => {
        if (this.transition === transition) {
          this.active = false;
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
