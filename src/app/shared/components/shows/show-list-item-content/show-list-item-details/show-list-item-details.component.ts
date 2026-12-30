import { DecimalPipe } from '@angular/common';
import { Component, computed, inject, input } from '@angular/core';
import { TickerComponent } from '@shared/components/ticker/ticker.component';
import type { ShowInfo } from '@type/Show';
import { SHOW_LIST_CONTEXT } from '@shared/components/shows/show-list.context';

@Component({
  selector: 't-show-list-item-details',
  imports: [DecimalPipe, TickerComponent],
  templateUrl: './show-list-item-details.component.html',
  styleUrl: './show-list-item-details.component.scss',
})
export class ShowListItemDetailsComponent {
  showInfo = input.required<ShowInfo>();
  isShowEnded = input(false);
  episodeDate = input<string>('');
  firstAiredDate = input<string>('');

  private readonly listContext = inject(SHOW_LIST_CONTEXT, { optional: true });

  display = computed(() => this.listContext?.display() ?? {});
  metaItems = computed(() => this.showInfo().showMeta ?? []);
}
