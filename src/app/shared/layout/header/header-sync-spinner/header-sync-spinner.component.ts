import { Component, inject } from '@angular/core';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { SyncService } from '@core/sync/sync.service';

@Component({
  selector: 't-header-sync-spinner',
  imports: [MatProgressSpinnerModule],
  templateUrl: './header-sync-spinner.component.html',
  styleUrl: './header-sync-spinner.component.scss',
})
export class HeaderSyncSpinnerComponent {
  private readonly syncService = inject(SyncService);
}
