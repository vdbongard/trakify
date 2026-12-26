import { ComponentFixture, TestBed } from '@angular/core/testing';
import { PersonLinksComponent } from './person-links.component';

describe('PersonLinksComponent', () => {
  let fixture: ComponentFixture<PersonLinksComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [PersonLinksComponent],
    }).compileComponents();
  });

  it('hides section when links are empty', () => {
    fixture = TestBed.createComponent(PersonLinksComponent);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('h2')).toBeFalsy();
  });

  it('renders external links with target _blank and rel noopener noreferrer', () => {
    fixture = TestBed.createComponent(PersonLinksComponent);
    fixture.componentRef.setInput('links', [
      { label: 'Trakt', href: 'https://app.trakt.tv/people/zoe-saldana' },
      { label: 'TMDB', href: 'https://www.themoviedb.org/person/8691' },
    ]);
    fixture.detectChanges();

    const anchors = fixture.nativeElement.querySelectorAll('a') as NodeListOf<HTMLAnchorElement>;
    expect(anchors).toHaveLength(2);
    expect(anchors[0].textContent?.trim()).toBe('Trakt');
    expect(anchors[0].href).toBe('https://app.trakt.tv/people/zoe-saldana');
    expect(anchors[0].target).toBe('_blank');
    expect(anchors[0].rel).toBe('noopener noreferrer');
  });
});
