import { Component, input } from '@angular/core';
import { MatProgressBarModule } from '@angular/material/progress-bar';

@Component({
  selector: 't-show-progress-bar',
  imports: [MatProgressBarModule],
  templateUrl: './show-progress-bar.component.html',
  styleUrl: './show-progress-bar.component.scss',
})
export class ShowProgressBarComponent {
  value = input.required<number>();
}
