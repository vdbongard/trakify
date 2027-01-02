import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { PersonStateService } from '../../person-state.service';
import { PersonDetailsComponent } from './person-details.component';

describe('PersonDetailsComponent', () => {
  let fixture: ComponentFixture<PersonDetailsComponent>;
  let birthday: ReturnType<typeof signal<string | null>>;
  let deathday: ReturnType<typeof signal<string | null>>;
  let birthplace: ReturnType<typeof signal<string | null>>;
  let height: ReturnType<typeof signal<number | null>>;

  beforeEach(async () => {
    birthday = signal<string | null>(null);
    deathday = signal<string | null>(null);
    birthplace = signal<string | null>(null);
    height = signal<number | null>(null);

    await TestBed.configureTestingModule({
      imports: [PersonDetailsComponent],
      providers: [
        {
          provide: PersonStateService,
          useValue: { birthday, deathday, birthplace, height },
        },
      ],
    }).compileComponents();
  });

  it('shows empty state when no biographical details exist', () => {
    fixture = TestBed.createComponent(PersonDetailsComponent);
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('No details available.');
  });

  it('renders separate Birthday, Age, Height, and Birthplace entries for a living person', () => {
    birthday.set('1971-02-01');
    height.set(177.8);
    birthplace.set('Raleigh, North Carolina, USA');
    fixture = TestBed.createComponent(PersonDetailsComponent);
    fixture.detectChanges();

    const paragraphs = [...fixture.nativeElement.querySelectorAll('p')].map((element) =>
      element.textContent.trim(),
    );
    expect(paragraphs[0]).toBe('Birthday: 1. Feb. 1971');
    expect(paragraphs[1]).toMatch(/^Age: \d+$/);
    expect(paragraphs[2]).toBe('Height: 1.78 m');
    expect(paragraphs[3]).toBe('Birthplace: Raleigh, North Carolina, USA');
  });

  it('renders death date with age at death and omits current Age entry', () => {
    birthday.set('1950-03-10');
    deathday.set('2020-03-10');
    fixture = TestBed.createComponent(PersonDetailsComponent);
    fixture.detectChanges();

    const paragraphs = [...fixture.nativeElement.querySelectorAll('p')].map((element) =>
      element.textContent.trim(),
    );
    expect(paragraphs[0]).toBe('Birthday: 10. Mar. 1950');
    expect(paragraphs[1]).toContain('Died: 10. Mar. 2020');
    expect(paragraphs[1]).toContain('(aged 70)');
    expect(paragraphs.some((line) => line.startsWith('Age:'))).toBe(false);
  });
});
