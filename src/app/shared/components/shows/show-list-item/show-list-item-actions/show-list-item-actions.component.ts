import { Component, computed, inject, input } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatMenuModule } from '@angular/material/menu';
import type { ShowInfo } from '@type/Show';
import { SHOW_LIST_CONTEXT } from '../../show-list.context';

@Component({
  selector: 't-show-list-item-actions',
  imports: [MatButtonModule, MatIconModule, MatMenuModule],
  templateUrl: './show-list-item-actions.component.html',
  styleUrl: './show-list-item-actions.component.scss',
})
export class ShowListItemActionsComponent {
  showInfo = input.required<ShowInfo>();

  private readonly listContext = inject(SHOW_LIST_CONTEXT, { optional: true });

  withAddButtons = computed(() => Boolean(this.listContext?.display().addButtons));
  menu = computed(() => this.listContext?.menu());
  isAdded = computed(() => Boolean(this.showInfo().showProgress || this.showInfo().showWatched));

  onToggleShow(event: Event): void {
    event.stopPropagation();
    event.preventDefault();
    const show = this.showInfo().show;
    if (this.showInfo().isWatchlist) {
      this.listContext?.emitRemove(show);
    } else {
      this.listContext?.emitAdd(show);
    }
  }

  preventEvent(event: Event): void {
    event.stopPropagation();
    event.preventDefault();
  }
}
