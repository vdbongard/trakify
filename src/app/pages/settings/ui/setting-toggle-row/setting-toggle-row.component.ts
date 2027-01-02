import { Component, input, output } from '@angular/core';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';

@Component({
  selector: 't-setting-toggle-row',
  imports: [MatSlideToggleModule],
  templateUrl: './setting-toggle-row.component.html',
  styleUrl: './setting-toggle-row.component.scss',
})
export class SettingToggleRowComponent {
  idPrefix = input.required<string>();
  label = input.required<string>();
  description = input.required<string>();
  checked = input.required<boolean>();

  checkedChange = output<boolean>();
}
