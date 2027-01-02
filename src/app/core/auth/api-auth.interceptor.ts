import { HttpInterceptorFn } from '@angular/common/http';
import { Config } from '@core/config/config';

export const apiAuthInterceptor: HttpInterceptorFn = (request, next) => {
  if (request.url.startsWith(Config.traktBaseUrl)) {
    const traktRequest = request.clone({
      setHeaders: Config.traktOptions.headers as Record<string, string>,
    });
    return next(traktRequest);
  }

  if (request.url.startsWith(Config.tmdbBaseUrl)) {
    const tmdbRequest = request.clone({
      params: request.params.set('api_key', Config.tmdbApiKey),
    });
    return next(tmdbRequest);
  }

  return next(request);
};
