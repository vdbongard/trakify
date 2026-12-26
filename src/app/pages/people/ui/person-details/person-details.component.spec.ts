import { ComponentFixture, TestBed } from '@angular/core/testing';
import { PersonDetailsComponent } from './person-details.component';

describe('PersonDetailsComponent', () => {
  let fixture: ComponentFixture<PersonDetailsComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [PersonDetailsComponent],
    }).compileComponents();
  });

  it('shows empty state when no biographical details exist', () => {
    fixture = TestBed.createComponent(PersonDetailsComponent);
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('No details available.');
  });

  it('renders separate Birthday, Age, Height, and Birthplace entries for a living person', () => {
    fixture = TestBed.createComponent(PersonDetailsComponent);
    fixture.componentRef.setInput('birthday', '1971-02-01');
    fixture.componentRef.setInput('height', 177.8);
    fixture.componentRef.setInput('birthplace', 'Raleigh, North Carolina, USA');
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
    fixture = TestBed.createComponent(PersonDetailsComponent);
    fixture.componentRef.setInput('birthday', '1950-03-10');
    fixture.componentRef.setInput('deathday', '2020-03-10');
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
