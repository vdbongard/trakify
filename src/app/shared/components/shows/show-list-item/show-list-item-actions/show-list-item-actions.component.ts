import { Component, input, output } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatMenu, MatMenuModule } from '@angular/material/menu';
import type { ShowProgress } from '@type/trakt/progress';
import type { Show, ShowWatched } from '@type/trakt/show';

@Component({
  selector: 't-show-list-item-actions',
  imports: [MatButtonModule, MatIconModule, MatMenuModule],
  templateUrl: './show-list-item-actions.component.html',
  styleUrl: './show-list-item-actions.component.scss',
})
export class ShowListItemActionsComponent {
  show = input.required<Show>();
  showWatched = input<ShowWatched>();
  progress = input<ShowProgress>();
  isFavorite = input<boolean>();
  isHidden = input<boolean>();
  isWatchlist = input<boolean>();
  withAddButtons = input<boolean>();
  menu = input<MatMenu>();

  addShow = output<Show>();
  removeShow = output<Show>();

  preventEvent(event: Event): void {
    event.stopPropagation();
    event.preventDefault();
  }
}
