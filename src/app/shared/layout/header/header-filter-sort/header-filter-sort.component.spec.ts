import { ComponentFixture, TestBed } from '@angular/core/testing';
import type { Config } from '@type/Config';
import { createMockConfig } from '@shared/mocks/mockConfig';
import { provideAppIcons } from '@core/media/app-icons';
import { ConfigService } from '@core/config/config.service';
import { HeaderFilterSortComponent } from './header-filter-sort.component';

describe('HeaderFilterSortComponent', () => {
  async function createComponent(
    options: { hasFilter?: boolean; hasSort?: boolean; url?: string; config?: Config } = {},
  ): Promise<ComponentFixture<HeaderFilterSortComponent>> {
    await TestBed.configureTestingModule({
      imports: [HeaderFilterSortComponent],
      providers: [provideAppIcons()],
    }).compileComponents();

    const fixture = TestBed.createComponent(HeaderFilterSortComponent);
    fixture.componentRef.setInput('hasFilter', options.hasFilter ?? true);
    fixture.componentRef.setInput('hasSort', options.hasSort ?? true);
    fixture.componentRef.setInput('url', options.url ?? '/shows/progress');
    if (options.config) {
      fixture.componentRef.setInput('config', options.config);
    }
    fixture.detectChanges();
    return fixture;
  }

  it('onFilterChange disables opposite-category active filter and syncs config', async () => {
    const config = createMockConfig();
    config.filters[0].value = true;
    config.filters[1].value = true;

    const fixture = await createComponent({ config });
    const component = fixture.componentInstance;

    const syncSpy = vi.spyOn(TestBed.inject(ConfigService).config, 'sync');
    component.onFilterChange(config.filters[0]);

    expect(config.filters[1].value).toBe(false);
    expect(syncSpy).toHaveBeenCalled();
  });

  it('onFilterChange exits when config input is missing', async () => {
    const fixture = await createComponent();
    const component = fixture.componentInstance;
    const syncSpy = vi.spyOn(TestBed.inject(ConfigService).config, 'sync');

    component.onFilterChange({ category: 'hide', name: 'No new episodes', value: true } as never);

    expect(syncSpy).not.toHaveBeenCalled();
  });
});
