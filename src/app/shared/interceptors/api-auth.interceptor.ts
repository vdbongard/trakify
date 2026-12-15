import { HttpInterceptorFn } from '@angular/common/http';
import { Config } from '../config';

export const apiAuthInterceptor: HttpInterceptorFn = (req, next) => {
  if (req.url.startsWith(Config.traktBaseUrl)) {
    const traktReq = req.clone({
      setHeaders: Config.traktOptions.headers as Record<string, string>,
    });
    return next(traktReq);
  }

  if (req.url.startsWith(Config.tmdbBaseUrl)) {
    const tmdbReq = req.clone({
      params: req.params.set('api_key', Config.tmdbApiKey),
    });
    return next(tmdbReq);
  }

  return next(req);
};
