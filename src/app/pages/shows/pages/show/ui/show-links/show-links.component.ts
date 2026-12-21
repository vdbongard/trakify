import { Component, input } from '@angular/core';
import { Show } from '@type/trakt/show';
import { TmdbShow } from '@type/tmdb/show';
import { MatButtonModule } from '@angular/material/button';

@Component({
  selector: 't-show-links',
  imports: [MatButtonModule],
  templateUrl: './show-links.component.html',
  styleUrl: './show-links.component.scss',
})
export class ShowLinksComponent {
  show = input<Show>();
  tmdbShow = input<TmdbShow>();
}
