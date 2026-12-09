import { ComponentFixture, TestBed } from '@angular/core/testing';
import StatisticsComponent from './statistics.component';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { provideTanStackQuery, QueryClient } from '@tanstack/angular-query';
import { mockSnackBarProvider } from '@shared/mocks/mockSnackBar';

describe('StatisticsComponent', () => {
  let fixture: ComponentFixture<StatisticsComponent>;
  let queryClient: QueryClient;

  beforeEach(async () => {
    queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });

    await TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideTanStackQuery(() => queryClient),
        mockSnackBarProvider,
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(StatisticsComponent);
    fixture.detectChanges();
  });

  it('should render statistics section headings and watched loading state', () => {
    const sectionTitles = Array.from(fixture.nativeElement.querySelectorAll('h2')).map(
      (el) => (el as HTMLHeadingElement).textContent?.trim() ?? '',
    );
    const spinner = fixture.nativeElement.querySelector('t-spinner');

    expect(sectionTitles).toEqual(['Shows', 'Episodes', 'Watched']);
    expect(spinner).toBeTruthy();
  });
});
