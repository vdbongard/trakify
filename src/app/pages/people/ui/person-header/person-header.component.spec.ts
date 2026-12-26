import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideTmdbImageLoader } from '@shared/tmdb-image-loader';
import { PersonHeaderComponent } from './person-header.component';

describe('PersonHeaderComponent', () => {
  let fixture: ComponentFixture<PersonHeaderComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [PersonHeaderComponent],
      providers: [provideTmdbImageLoader()],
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
    fixture = TestBed.createComponent(PersonHeaderComponent);
    if (inputs?.name !== undefined) fixture.componentRef.setInput('name', inputs.name);
    if (inputs?.knownForDepartment !== undefined) {
      fixture.componentRef.setInput('knownForDepartment', inputs.knownForDepartment);
    }
    if (inputs?.biography !== undefined) {
      fixture.componentRef.setInput('biography', inputs.biography);
    }
    if (inputs?.profilePath !== undefined) {
      fixture.componentRef.setInput('profilePath', inputs.profilePath);
    }
    if (inputs?.isDefaultPortrait !== undefined) {
      fixture.componentRef.setInput('isDefaultPortrait', inputs.isDefaultPortrait);
    }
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
    const portrait = fixture.nativeElement.querySelector(
      'img.poster-thumbnail',
    ) as HTMLImageElement;
    portrait.dispatchEvent(new Event('error'));
    fixture.detectChanges();

    const fallback = fixture.nativeElement.querySelector(
      'img.poster-thumbnail',
    ) as HTMLImageElement;
    expect(fallback.src).toContain('/poster.png');
  });
});
