import { Component, input } from '@angular/core';
import { MatProgressBarModule } from '@angular/material/progress-bar';

@Component({
  selector: 't-show-progress-bar',
  imports: [MatProgressBarModule],
  template: `
    <mat-progress-bar
      mode="determinate"
      [value]="value()"
      aria-label="Shows episodes completed percentage of all aired episodes"
    />
  `,
  styles: ':host { display: block; }',
})
export class ShowProgressBarComponent {
  value = input.required<number>();
}
