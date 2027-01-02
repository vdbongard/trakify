import { bootstrapApplication } from '@angular/platform-browser';
import { appConfig } from './app/app.config';
import { App } from './app/app';
import { prefetchWeeklyShows } from './app/core/data/shows/prefetch-weekly-shows';

prefetchWeeklyShows();
bootstrapApplication(App, appConfig).catch((err) => console.error(err));
