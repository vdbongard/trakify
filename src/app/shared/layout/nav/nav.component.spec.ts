import { ComponentFixture, DeferBlockState, TestBed } from '@angular/core/testing';
import { NavComponent } from './nav.component';
import { provideRouter } from '@angular/router';
import type { Link } from '@type/Router';
import { provideAppIcons } from '@core/media/app-icons';

describe('NavComponent', () => {
  let component: NavComponent;
  let fixture: ComponentFixture<NavComponent>;
  let nativeElement: HTMLElement;

  async function renderDeferBlocks(): Promise<void> {
    for (const deferBlock of await fixture.getDeferBlocks()) {
      await deferBlock.render(DeferBlockState.Complete);
    }
    await fixture.whenStable();
  }

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [NavComponent],
      providers: [provideAppIcons(), provideRouter([])],
    }).compileComponents();

    fixture = TestBed.createComponent(NavComponent);
    component = fixture.componentInstance;
    nativeElement = fixture.nativeElement as HTMLElement;
    await fixture.whenStable();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('renders a lightweight main landmark without sidenav when logged out', async () => {
    fixture.componentRef.setInput('isLoggedIn', false);

    await fixture.whenStable();

    expect(nativeElement.querySelector('main.main-content')).toBeTruthy();
    expect(nativeElement.querySelector('mat-sidenav-container')).toBeNull();
    expect(nativeElement.querySelectorAll('a.sidenav-link').length).toBe(0);
  });

  it('defers and renders sidenav links when logged in', async () => {
    fixture.componentRef.setInput('isLoggedIn', true);
    fixture.detectChanges();
    await renderDeferBlocks();

    const links = nativeElement.querySelectorAll<HTMLAnchorElement>('a.sidenav-link');
    const labels = Array.from(
      nativeElement.querySelectorAll<HTMLElement>('.sidenav-link-name'),
    ).map((label) => label.textContent?.trim() ?? '');
    expect(labels).toEqual(['Shows', 'Lists', 'Statistics']);
    expect(links[0].getAttribute('href')).toBe('/shows');
    expect(links[1].getAttribute('href')).toBe('/lists');
    expect(links[2].getAttribute('href')).toBe('/statistics');
  });

  it('defers and renders tab links when there is an active tab', async () => {
    const tabLinks: Link[] = [
      { name: 'Progress', url: '/shows/progress' },
      { name: 'Upcoming', url: '/shows/upcoming' },
    ];
    fixture.componentRef.setInput('activeTabLink', tabLinks[0]);
    fixture.componentRef.setInput('tabLinks', tabLinks);
    fixture.detectChanges();
    await renderDeferBlocks();

    const tabs = nativeElement.querySelectorAll<HTMLAnchorElement>('a[mat-tab-link]');
    const texts = Array.from(tabs).map((link) => link.textContent?.trim() ?? '');
    expect(texts).toEqual(['Progress', 'Upcoming']);
    expect(tabs[0].getAttribute('href')).toBe('/shows/progress');
    expect(tabs[1].getAttribute('href')).toBe('/shows/upcoming');
  });

  it('keeps the authenticated nav shell mounted while an auth refresh is in progress', async () => {
    fixture.componentRef.setInput('isLoggedIn', false);
    fixture.componentRef.setInput('isAuthRefreshing', true);
    fixture.detectChanges();
    await renderDeferBlocks();

    expect(nativeElement.querySelector('mat-sidenav-container')).toBeTruthy();
    expect(nativeElement.querySelector('main.main-content')).toBeNull();
  });
});
