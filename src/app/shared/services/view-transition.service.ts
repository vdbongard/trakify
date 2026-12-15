import { Injectable } from '@angular/core';

@Injectable({
  providedIn: 'root',
})
export class ViewTransitionService {
  private transition?: ViewTransition;

  track(transition: ViewTransition): void {
    this.transition = transition;
  }

  async whenFinished(): Promise<void> {
    await this.transition?.finished.catch(() => undefined);
  }
}
