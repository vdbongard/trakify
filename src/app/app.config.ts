import {
  ApplicationConfig,
  inject,
  isDevMode,
  provideAppInitializer,
  provideBrowserGlobalErrorListeners,
} from '@angular/core';
import {
  provideRouter,
  withComponentInputBinding,
  withInMemoryScrolling,
  withViewTransitions,
} from '@angular/router';
import { routes } from './app.routes';
import { provideServiceWorker } from '@angular/service-worker';
import { provideHttpClient, withInterceptors, withInterceptorsFromDi } from '@angular/common/http';
import { apiAuthInterceptor } from './core/auth/api-auth.interceptor';
import { OAuthStorage, provideOAuthClient } from 'angular-oauth2-oidc';
import { trackViewTransitions } from './core/transitions/track-view-transitions';
import { firebaseProviders } from '../firebase.providers';
import { provideTanStackQuery, QueryClient } from '@tanstack/angular-query';
import { withDevtools } from '@tanstack/angular-query-devtools';
import { withPersistQueryClient } from '@tanstack/angular-query-persist-client';
import { QueryPersistenceService } from './core/query/query-persistence.service';
import { MAT_RIPPLE_GLOBAL_OPTIONS, RippleGlobalOptions } from '@angular/material/core';
import { provideAppIcons } from './core/media/app-icons';
import { provideTmdbImageLoader } from './core/media/tmdb-image-loader';
import { ScrollbarHeightService } from './core/media/scrollbar-height.service';
import { ConfigService } from './core/config/config.service';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideAppInitializer(() => {
      inject(ScrollbarHeightService);
    }),
    provideAppIcons(),
    provideTmdbImageLoader(),
    provideRouter(
      routes,
      withInMemoryScrolling({ scrollPositionRestoration: 'enabled' }),
      withViewTransitions({ onViewTransitionCreated: trackViewTransitions }),
      withComponentInputBinding(),
    ),
    provideServiceWorker('ngsw-worker.js', {
      enabled: !isDevMode(),
      registrationStrategy: 'registerWhenStable:30000',
    }),
    provideHttpClient(withInterceptors([apiAuthInterceptor]), withInterceptorsFromDi()),
    provideOAuthClient({
      resourceServer: {
        allowedUrls: ['https://api.trakt.tv'],
        sendAccessToken: true,
      },
    }),
    {
      provide: OAuthStorage,
      useFactory: (): OAuthStorage => localStorage,
    },
    {
      provide: MAT_RIPPLE_GLOBAL_OPTIONS,
      useFactory: (): RippleGlobalOptions => {
        const configService = inject(ConfigService);
        return {
          get disabled(): boolean {
            return !configService.config.signal().rippleEffect;
          },
        };
      },
    },
    firebaseProviders,
    provideTanStackQuery(
      () => new QueryClient(),
      withPersistQueryClient(() => inject(QueryPersistenceService).createPersistOptions()),
      withDevtools(() => ({
        initialIsOpen: false,
        buttonPosition: 'bottom-left',
      })),
    ),
  ],
};
