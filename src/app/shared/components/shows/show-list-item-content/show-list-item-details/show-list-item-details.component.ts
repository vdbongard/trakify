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
  withRelativeDate = input<boolean>();
  isShowEnded = input<boolean>();
  showStatus = input<string>();
  episode = input<EpisodeFull>();
  firstAiredDate = input<string>('');
  firstAiredRelativeDate = input<string>('');
  showMeta = input<ShowMeta[]>();

  episodeDate = computed(() =>
    this.withRelativeDate() && this.episode()?.first_aired
      ? this.firstAiredRelativeDate()
      : this.firstAiredDate(),
  );
  metaItems = computed(() => this.showMeta() ?? []);
}
