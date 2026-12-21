import { Component, inject } from '@angular/core';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { SyncService } from '@services/sync.service';

@Component({
  selector: 't-header-sync-spinner',
  imports: [MatProgressSpinnerModule],
  template: `
    @if (syncService.isSyncing()) {
      <mat-spinner diameter="24" class="tertiary-spinner" />
    }
  `,
  styles: ':host { display: contents; }',
})
export class HeaderSyncSpinnerComponent {
  syncService = inject(SyncService);
}
