import { Component, computed, input } from '@angular/core';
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

  links = computed<{ label: string; href: string }[]>(() => {
    const tmdbShow = this.tmdbShow();
    const candidates: [string, string | number | null | undefined, string][] = [
      ['Website', tmdbShow?.homepage, ''],
      ...this.buildShowCandidates(this.show()),
      ...this.buildSocialCandidates(tmdbShow),
    ];

    return candidates
      .filter(([, value]) => Boolean(value))
      .map(([label, value, prefix]) => ({ label, href: `${prefix}${value}` }));
  });

  private buildShowCandidates(
    show: Show | undefined,
  ): [string, string | number | null | undefined, string][] {
    const showIds = show?.ids;
    if (!showIds) return [];
    return [
      ['Trakt', showIds.slug, 'https://trakt.tv/shows/'],
      ['TMDB', showIds.tmdb, 'https://www.themoviedb.org/tv/'],
      ['IMDB', showIds.imdb, 'https://imdb.com/title/'],
      ['TVDB', showIds.tvdb, 'https://www.thetvdb.com/dereferrer/series/'],
    ];
  }

  private buildSocialCandidates(
    tmdbShow: TmdbShow | undefined,
  ): [string, string | number | null | undefined, string][] {
    const externalIds = tmdbShow?.external_ids;
    if (!externalIds) return [];
    return [
      ['Twitter', externalIds.twitter_id, 'https://www.twitter.com/'],
      ['Instagram', externalIds.instagram_id, 'https://www.instagram.com/'],
      ['Facebook', externalIds.facebook_id, 'https://www.facebook.com/'],
    ];
  }
}
