import { Component, effect, input, numberAttribute, signal } from '@angular/core';
import { MatProgressSpinner } from '@angular/material/progress-spinner';

@Component({
  selector: 't-spinner',
  imports: [MatProgressSpinner],
  templateUrl: './spinner.component.html',
  styleUrl: './spinner.component.scss',
})
export class SpinnerComponent {
  readonly loadingDelay = input(800, { transform: numberAttribute });

  readonly spinnerVisible = signal(false);
  private spinnerTimeout?: number;

  readonly showSpinnerAfterDelay = effect((onCleanup) => {
    clearTimeout(this.spinnerTimeout);
    const delay = this.loadingDelay();
    if (delay <= 0) {
      this.spinnerVisible.set(true);
      return;
    }
    this.spinnerVisible.set(false);
    this.spinnerTimeout = setTimeout(() => {
      this.spinnerVisible.set(true);
    }, delay);
    onCleanup(() => clearTimeout(this.spinnerTimeout));
  });
}
