import { EnvironmentInjector, inject } from '@angular/core';
import { Router } from '@angular/router';
import { ConfigService } from '@core/config/config.service';
import { episodeUrlTarget } from '../../helpers/episode-url';

export async function historyReturn(): Promise<void> {
  const url = inject(Router).currentNavigation()?.previousNavigation?.finalUrl?.toString();
  if (!url || !episodeUrlTarget(url)) return;

  const injector = inject(EnvironmentInjector);
  const language = inject(ConfigService).config.signal().language;
  const { HistoryService } = await import('./history.service');
  await injector.get(HistoryService).warmFirstPage(language);
}
