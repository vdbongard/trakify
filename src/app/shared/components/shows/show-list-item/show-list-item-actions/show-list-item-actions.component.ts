import { Component, input, output } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatMenu, MatMenuModule } from '@angular/material/menu';
import type { Show, ShowProgress, ShowWatched } from '@type/Trakt';

@Component({
  selector: 't-show-list-item-actions',
  imports: [MatButtonModule, MatIconModule, MatMenuModule],
  template: `
    <div class="show-button">
      @if (withAddButtons() && show()) {
        @if (progress() || showWatched()) {
          <button matIconButton aria-label="Show added" disabled>
            <mat-icon svgIcon="check" />
          </button>
        }
        @if (isWatchlist() !== undefined && !(progress() || showWatched())) {
          <button
            matIconButton
            [attr.aria-label]="isWatchlist() ? 'Remove show' : 'Add show'"
            (click)="
              preventEvent($event); isWatchlist() ? removeShow.emit(show()) : addShow.emit(show())
            "
          >
            <mat-icon [svgIcon]="isWatchlist() ? 'remove' : 'add'" />
          </button>
        }
      }
      @if (!withAddButtons() && menu() && show()) {
        <button
          matIconButton
          aria-label="Menu"
          (click)="preventEvent($event)"
          [matMenuTriggerFor]="menu() ?? null"
          [matMenuTriggerData]="{ show: show(), isFavorite: isFavorite(), isHidden: isHidden() }"
        >
          <mat-icon svgIcon="more_vert" />
        </button>
      }
    </div>
  `,
  styles: `
    :host {
      display: contents;
    }

    .show-button {
      grid-column: 3;
      margin-left: -1rem;
    }
  `,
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
