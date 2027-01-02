import { Component, input } from '@angular/core';

@Component({
  selector: 't-settings-section',
  templateUrl: './settings-section.component.html',
  styleUrl: './settings-section.component.scss',
})
export class SettingsSectionComponent {
  heading = input.required<string>();
  headingId = input.required<string>();
}
