import { ComponentFixture, TestBed } from '@angular/core/testing';
import { HttpErrorResponse } from '@angular/common/http';

import { ErrorText } from './error-text.component';

describe('ErrorText', () => {
  let component: ErrorText;
  let fixture: ComponentFixture<ErrorText>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [ErrorText],
    }).compileComponents();

    fixture = TestBed.createComponent(ErrorText);
    component = fixture.componentInstance;
    fixture.componentRef.setInput('error', Error('Test error message'));
    await fixture.whenStable();
  });

  it('should render an HTTP failure as a message a reader can act on', async () => {
    fixture.componentRef.setInput(
      'error',
      new HttpErrorResponse({ status: 0, url: 'https://api.trakt.tv/shows/avatar' }),
    );

    await fixture.whenStable();

    expect(fixture.nativeElement.querySelector('p')?.textContent).toBe(
      'Could not reach the server. Check your connection and try again.',
    );
  });

  it('should render a primitive error value', async () => {
    fixture.componentRef.setInput('error', 'Something failed' as unknown as Error);

    await fixture.whenStable();

    expect(fixture.nativeElement.textContent).toBe('Something failed');
  });

  it('should only render the Retry button when asked, and emit on click', async () => {
    expect(fixture.nativeElement.querySelector('button')).toBeNull();

    const retry = vi.fn();
    component.retry.subscribe(retry);
    fixture.componentRef.setInput('showRetry', true);
    await fixture.whenStable();

    const button: HTMLButtonElement | null = fixture.nativeElement.querySelector('button');
    expect(button?.textContent?.trim()).toBe('Retry');

    button?.click();

    expect(retry).toHaveBeenCalled();
  });
});
