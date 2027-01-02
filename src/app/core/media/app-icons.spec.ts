import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { MatIconRegistry } from '@angular/material/icon';
import { firstValueFrom } from 'rxjs';
import { APP_ICON_NAMES, provideAppIcons } from './app-icons';

describe('app-icons', () => {
  let iconRegistry: MatIconRegistry;
  let httpMock: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), provideAppIcons()],
    });

    iconRegistry = TestBed.inject(MatIconRegistry);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('registers all 25 Material SVG icons locally without network requests', async () => {
    expect(APP_ICON_NAMES).toHaveLength(25);

    for (const name of APP_ICON_NAMES) {
      const svg = await firstValueFrom(iconRegistry.getNamedSvgIcon(name));
      expect(svg.tagName.toLowerCase()).toBe('svg');
      expect(svg.getAttribute('viewBox')).toBe('0 0 24 24');
      expect(svg.getAttribute('fill')).toBe('currentColor');
      expect(svg.querySelector('path, rect')).toBeTruthy();
    }
  });
});
