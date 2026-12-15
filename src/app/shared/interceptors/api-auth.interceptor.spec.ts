import { HttpRequest, HttpResponse } from '@angular/common/http';
import { of } from 'rxjs';
import { apiAuthInterceptor } from './api-auth.interceptor';
import { Config } from '../config';

describe('apiAuthInterceptor', () => {
  it('should add trakt headers for trakt URLs', () => {
    const req = new HttpRequest('GET', `${Config.traktBaseUrl}/shows`);
    const next = vi.fn((request: HttpRequest<unknown>) =>
      of(new HttpResponse({ body: request, status: 200 })),
    );

    apiAuthInterceptor(req, next);

    expect(next).toHaveBeenCalledTimes(1);
    const [clonedReq] = next.mock.calls[0]!;

    expect(clonedReq.headers.get('trakt-api-version')).toBe('2');
    expect(clonedReq.headers.get('trakt-api-key')).toMatch(/^[a-f0-9]{64}$/);
  });

  it('should attach tmdb api_key query param without Authorization header for CORS-simple tmdb URLs', () => {
    const plainReq = new HttpRequest('GET', `${Config.tmdbBaseUrl}/tv/1399`);
    const extendedReq = new HttpRequest(
      'GET',
      `${Config.tmdbBaseUrl}/tv/1399?append_to_response=videos,external_ids,aggregate_credits`,
    );
    const next = vi.fn((request: HttpRequest<unknown>) =>
      of(new HttpResponse({ body: request, status: 200 })),
    );

    apiAuthInterceptor(plainReq, next);
    apiAuthInterceptor(extendedReq, next);

    expect(next).toHaveBeenCalledTimes(2);
    const [clonedPlain] = next.mock.calls[0]!;
    const [clonedExtended] = next.mock.calls[1]!;

    expect(clonedPlain.headers.get('Authorization')).toBeNull();
    expect(clonedPlain.params.get('api_key')).toBe(Config.tmdbApiKey);
    expect(clonedPlain.urlWithParams).toBe(
      `${Config.tmdbBaseUrl}/tv/1399?api_key=${Config.tmdbApiKey}`,
    );

    expect(clonedExtended.headers.get('Authorization')).toBeNull();
    expect(clonedExtended.params.get('api_key')).toBe(Config.tmdbApiKey);
    expect(clonedExtended.urlWithParams).toBe(
      `${Config.tmdbBaseUrl}/tv/1399?append_to_response=videos,external_ids,aggregate_credits&api_key=${Config.tmdbApiKey}`,
    );
  });

  it('should pass through request unchanged for other URLs', () => {
    const req = new HttpRequest('GET', 'https://api.example.com/data');
    const next = vi.fn((request: HttpRequest<unknown>) =>
      of(new HttpResponse({ body: request, status: 200 })),
    );

    apiAuthInterceptor(req, next);

    expect(next).toHaveBeenCalledWith(req);
  });
});
