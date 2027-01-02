import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { page } from 'vitest/browser';
import { provideTmdbImageLoader } from '@core/media/tmdb-image-loader';
import { PersonStateService } from '../../person-state.service';
import { PersonHeaderComponent } from './person-header.component';

describe('PersonHeaderComponent', () => {
  let fixture: ComponentFixture<PersonHeaderComponent>;
  let displayName: ReturnType<typeof signal<string | undefined>>;
  let knownForDepartment: ReturnType<typeof signal<string | null>>;
  let biography: ReturnType<typeof signal<string | null>>;
  let profilePath: ReturnType<typeof signal<string | null>>;
  let isDefaultPortrait: ReturnType<typeof signal<boolean>>;

  beforeEach(async () => {
    displayName = signal<string | undefined>(undefined);
    knownForDepartment = signal<string | null>(null);
    biography = signal<string | null>(null);
    profilePath = signal<string | null>(null);
    isDefaultPortrait = signal(false);

    await TestBed.configureTestingModule({
      imports: [PersonHeaderComponent],
      providers: [
        provideTmdbImageLoader(),
        {
          provide: PersonStateService,
          useValue: {
            displayName,
            knownForDepartment,
            biography,
            profilePath,
            isDefaultPortrait,
          },
        },
      ],
    }).compileComponents();
  });

  function createComponent(inputs?: {
    name?: string;
    knownForDepartment?: string | null;
    biography?: string | null;
    profilePath?: string | null;
    isDefaultPortrait?: boolean;
    transitionName?: string;
  }): void {
    displayName.set(inputs?.name);
    knownForDepartment.set(inputs?.knownForDepartment ?? null);
    biography.set(inputs?.biography ?? null);
    profilePath.set(inputs?.profilePath ?? null);
    isDefaultPortrait.set(inputs?.isDefaultPortrait ?? false);

    fixture = TestBed.createComponent(PersonHeaderComponent);
    if (inputs?.transitionName !== undefined) {
      fixture.componentRef.setInput('transitionName', inputs.transitionName);
    }
    fixture.detectChanges();
  }

  it('renders name, department, biography, and lightbox portrait link', () => {
    createComponent({
      name: 'Zoe Saldaña',
      knownForDepartment: 'Acting',
      biography: 'An acclaimed actress.',
      profilePath: '/zoe.jpg',
      transitionName: 'person-zoe-saldana',
    });

    expect(fixture.nativeElement.querySelector('h1').textContent.trim()).toBe('Zoe Saldaña');
    expect(fixture.nativeElement.querySelector('h4').textContent.trim()).toBe('Acting');
    expect(fixture.nativeElement.querySelector('.overview').textContent.trim()).toBe(
      'An acclaimed actress.',
    );
    const link = fixture.nativeElement.querySelector('a.image-link') as HTMLAnchorElement;
    expect(link.href).toBe('https://image.tmdb.org/t/p/original/zoe.jpg');
  });

  it('omits biography section when biography is empty', () => {
    createComponent({ name: 'Actor', biography: '   ', isDefaultPortrait: true });
    expect(fixture.nativeElement.querySelector('.overview-section')).toBeFalsy();
    const fallback = fixture.nativeElement.querySelector('img') as HTMLImageElement;
    expect(fallback.src).toContain('/poster.png');
  });

  it('falls back to default portrait when TMDB portrait fails to load', () => {
    createComponent({ name: 'Actor', profilePath: '/broken.jpg' });
    const portrait = fixture.nativeElement.querySelector('img.artwork-image') as HTMLImageElement;
    portrait.dispatchEvent(new Event('error'));
    fixture.detectChanges();

    const fallback = fixture.nativeElement.querySelector('img.artwork-image') as HTMLImageElement;
    expect(fallback.src).toContain('/poster.png');
  });

  it('uses a taller collapsed biography on tablet and desktop viewports than on mobile', async () => {
    const initialWidth = window.innerWidth;
    const initialHeight = window.innerHeight;
    const longBiography =
      'An acclaimed actor known for television drama and film performances across decades. '.repeat(
        20,
      );

    try {
      await page.viewport(390, 844);
      createComponent({
        name: 'Bryan Cranston',
        knownForDepartment: 'Acting',
        biography: longBiography,
        profilePath: '/cranston.jpg',
      });
      fixture.nativeElement.style.display = 'block';
      fixture.nativeElement.style.width = '360px';
      const wrapper = fixture.nativeElement.querySelector('.overview-wrapper') as HTMLElement;
      wrapper.style.fontSize = '14px';
      wrapper.style.lineHeight = '20px';
      fixture.detectChanges();

      await expect.element(page.getByRole('button', { name: 'more' })).toBeVisible();
      const mobileCollapsedHeight = Math.round(wrapper.getBoundingClientRect().height);

      await page.viewport(768, 1024);
      fixture.nativeElement.style.width = '720px';
      fixture.detectChanges();

      await expect.element(page.getByRole('button', { name: 'more' })).toBeVisible();
      await vi.waitFor(() => {
        expect(Math.round(wrapper.getBoundingClientRect().height)).toBe(200);
      });
      expect(mobileCollapsedHeight).toBe(120);
    } finally {
      await page.viewport(initialWidth, initialHeight);
    }
  });
});
