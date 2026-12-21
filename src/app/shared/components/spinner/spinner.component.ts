import { Component, effect, input, linkedSignal, numberAttribute } from '@angular/core';
import { MatProgressSpinner } from '@angular/material/progress-spinner';

@Component({
  selector: 't-spinner',
  imports: [MatProgressSpinner],
  templateUrl: './spinner.component.html',
  styleUrl: './spinner.component.scss',
})
export class SpinnerComponent {
  readonly loadingDelay = input(800, { transform: numberAttribute });

  readonly spinnerVisible = linkedSignal(() => this.loadingDelay() <= 0);

  readonly showSpinnerAfterDelay = effect((onCleanup) => {
    const delay = this.loadingDelay();
    if (delay <= 0) return;

    const timeout = setTimeout(() => {
      this.spinnerVisible.set(true);
    }, delay);
    onCleanup(() => clearTimeout(timeout));
  });
}
