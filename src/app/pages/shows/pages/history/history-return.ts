import { EnvironmentInjector, inject } from '@angular/core';
import { Router } from '@angular/router';
import { ConfigService } from '@services/config.service';
import { episodeUrlTarget } from '@helper/episodeUrl';

export async function historyReturn(): Promise<void> {
  const url = inject(Router).currentNavigation()?.previousNavigation?.finalUrl?.toString();
  if (!url || !episodeUrlTarget(url)) return;

  const injector = inject(EnvironmentInjector);
  const language = inject(ConfigService).config.signal().language;
  const { HistoryService } = await import('../../data/history.service');
  await injector.get(HistoryService).warmFirstPage(language);
}
