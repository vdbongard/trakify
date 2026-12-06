import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import ShowsProgressComponent from './shows-progress.component';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideOAuthClient } from 'angular-oauth2-oidc';
import { provideTanStackQuery, QueryClient } from '@tanstack/angular-query';
import { provideRouter } from '@angular/router';
import { QueryPersistenceService } from '@services/query-persistence.service';

describe('ShowsProgressComponent', () => {
  let fixture: ComponentFixture<ShowsProgressComponent>;
  let isRestoringSignal: ReturnType<typeof signal<boolean>>;

  beforeEach(async () => {
    isRestoringSignal = signal(false);

    await TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        provideTanStackQuery(() => new QueryClient()),
        provideOAuthClient(),
        {
          provide: QueryPersistenceService,
          useValue: {
            isRestoring: isRestoringSignal,
          },
        },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(ShowsProgressComponent);
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(fixture.componentInstance).toBeTruthy();
  });

  it('should render FAB with add show link', () => {
    const fab: HTMLAnchorElement = fixture.nativeElement.querySelector('a[mat-fab]');
    expect(fab).toBeTruthy();
    expect(fab.getAttribute('aria-label')).toBe('Add show to watchlist');
    expect(fab.getAttribute('routerLink')).toBe('/shows/add-show');
  });

  it('should render t-shows component', () => {
    const shows = fixture.nativeElement.querySelector('t-shows');
    expect(shows).toBeTruthy();
  });

  it('should render spinner instead of empty list while IndexedDB query cache is restoring', () => {
    isRestoringSignal.set(true);
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('t-spinner')).toBeTruthy();
    expect(fixture.nativeElement.querySelector('t-shows')).toBeNull();
    expect(fixture.nativeElement.textContent).not.toContain('No shows to display.');

    isRestoringSignal.set(false);
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('t-spinner')).toBeNull();
    expect(fixture.nativeElement.querySelector('t-shows')).toBeTruthy();
  });
});
