import { TestBed } from '@angular/core/testing';
import { App } from './app';
import { provideOAuthClient } from 'angular-oauth2-oidc';
import { provideRouter } from '@angular/router';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { provideTanStackQuery, QueryClient } from '@tanstack/angular-query';
import { mockSwUpdateProvider } from '@shared/mocks/mockSwUpdate';
import { provideAppIcons } from '@shared/app-icons';
import { AppStatusService } from '@services/app-status.service';
import { HistoryService } from './pages/shows/data/history.service';
import { ShowsDiscoveryService } from './pages/shows/data/shows-discovery.service';

describe('App', () => {
  let appStatusInstantiated = false;

  beforeEach(async () => {
    appStatusInstantiated = false;

    await TestBed.configureTestingModule({
      imports: [App],
      providers: [
        provideAppIcons(),
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        provideTanStackQuery(() => new QueryClient()),
        mockSwUpdateProvider,
        provideOAuthClient(),
        {
          provide: AppStatusService,
          useFactory: (): AppStatusService => {
            appStatusInstantiated = true;
            return new AppStatusService();
          },
        },
      ],
    }).compileComponents();
  });

  it('should create the app', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    fixture.detectChanges();

    expect(app).toBeTruthy();
    expect(appStatusInstantiated).toBe(true);
    expect(fixture.nativeElement.querySelector('t-header')).toBeTruthy();
    expect(fixture.nativeElement.querySelector('t-nav')).toBeTruthy();
  });

  it('wires the Shows tab link prefetch callback to ShowsDiscoveryService.prefetchWeeklyShows', () => {
    const discoveryService = TestBed.inject(ShowsDiscoveryService);
    const prefetchSpy = vi.spyOn(discoveryService, 'prefetchWeeklyShows').mockResolvedValue();
    const fixture = TestBed.createComponent(App);
    const showsTab = fixture.componentInstance.tabLinks.find(
      (link) => link.url === '/shows/add-show',
    );

    expect(showsTab?.prefetch).toBeTypeOf('function');
    showsTab?.prefetch?.();

    expect(prefetchSpy).toHaveBeenCalledTimes(1);
  });

  it('wires the History tab link prefetch callback to HistoryService.prefetchFirstPage', async () => {
    const historyService = TestBed.inject(HistoryService);
    const prefetchSpy = vi.spyOn(historyService, 'prefetchFirstPage').mockResolvedValue();
    const fixture = TestBed.createComponent(App);
    const historyTab = fixture.componentInstance.tabLinks.find(
      (link) => link.url === '/shows/history',
    );

    expect(historyTab?.prefetch).toBeTypeOf('function');
    historyTab?.prefetch?.();

    await vi.waitFor(() => {
      expect(prefetchSpy).toHaveBeenCalledTimes(1);
    });
  });
});
