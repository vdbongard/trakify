import { Component, computed, input, output } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressSpinner } from '@angular/material/progress-spinner';
import { AppUpdateStatus } from '@type/AppUpdateStatus';

@Component({
  selector: 't-settings-update-button',
  imports: [MatButtonModule, MatIconModule, MatProgressSpinner],
  templateUrl: './settings-update-button.component.html',
  styleUrl: './settings-update-button.component.scss',
})
export class SettingsUpdateButtonComponent {
  private static readonly updateStatusUi: Record<
    AppUpdateStatus,
    { busy: boolean; buttonLabel: string }
  > = {
    idle: {
      busy: false,
      buttonLabel: 'Check for updates',
    },
    checking: {
      busy: true,
      buttonLabel: 'Checking...',
    },
    downloading: {
      busy: true,
      buttonLabel: 'Downloading...',
    },
    ready: {
      busy: false,
      buttonLabel: 'Install update',
    },
  };

  status = input.required<AppUpdateStatus>();
  enabled = input.required<boolean>();

  checkForUpdate = output<void>();
  installUpdate = output<void>();

  readonly isBusy = computed(
    () => SettingsUpdateButtonComponent.updateStatusUi[this.status()].busy,
  );
  readonly buttonLabel = computed(
    () => SettingsUpdateButtonComponent.updateStatusUi[this.status()].buttonLabel,
  );
}
