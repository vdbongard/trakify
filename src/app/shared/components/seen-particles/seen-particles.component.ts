import { Component, effect, output } from '@angular/core';

@Component({
  selector: 't-seen-particles',
  templateUrl: './seen-particles.component.html',
  styleUrl: './seen-particles.component.scss',
})
export class SeenParticlesComponent {
  finished = output<void>();

  readonly scheduleFinish = effect((onCleanup) => {
    const timeout = setTimeout(() => this.finished.emit(), 800);
    onCleanup(() => clearTimeout(timeout));
  });
}
