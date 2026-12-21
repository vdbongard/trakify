import { DecimalPipe } from '@angular/common';
import { Component, computed, input } from '@angular/core';
import { TickerComponent } from '@shared/components/ticker/ticker.component';
import type { ShowMeta } from '@type/Chip';
import type { EpisodeFull } from '@type/trakt/episode';

@Component({
  selector: 't-show-list-item-details',
  imports: [DecimalPipe, TickerComponent],
  templateUrl: './show-list-item-details.component.html',
  styleUrl: './show-list-item-details.component.scss',
})
export class ShowListItemDetailsComponent {
  withEpisode = input<boolean>();
  withFirstAirDate = input<boolean>();
  isShowEnded = input<boolean>();
  showStatus = input<string>();
  episode = input<EpisodeFull>();
  episodeDate = input<string>('');
  firstAiredDate = input<string>('');
  showMeta = input<ShowMeta[]>();

  metaItems = computed(() => this.showMeta() ?? []);
}
