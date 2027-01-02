import { Component, input } from '@angular/core';

@Component({
  selector: 't-setting-row',
  templateUrl: './setting-row.component.html',
  styleUrl: './setting-row.component.scss',
})
export class SettingRowComponent {
  label = input.required<string>();
  description = input.required<string>();
}
