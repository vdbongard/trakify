import { ComponentFixture, TestBed } from '@angular/core/testing';
import { page } from 'vitest/browser';
import { CollapsibleTextComponent } from './collapsible-text.component';

const LONG_TEXT =
  'Walter White is an overqualified high school chemistry teacher struggling with a recent diagnosis of stage-three lung cancer. ' +
  'Turning to a life of crime, he partners with a former student named Jesse Pinkman to produce and distribute crystal meth ' +
  'to secure his family financial future before he dies, while navigating the dangers of the criminal underworld across Albuquerque ' +
  'and facing escalating consequences from rival cartels, federal investigators, and his own growing ambition as Heisenberg. ' +
  'Every decision pulls him deeper into a double life that threatens everyone he claims to protect.';

describe('CollapsibleTextComponent', () => {
  let fixture: ComponentFixture<CollapsibleTextComponent>;
  let component: CollapsibleTextComponent;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [CollapsibleTextComponent],
    }).compileComponents();
  });

  function renderText(options?: {
    text?: string;
    width?: string;
    idPrefix?: string;
    preserveLineBreaks?: boolean;
    transitionDuration?: string;
  }): { wrapper: HTMLElement; content: HTMLElement } {
    fixture = TestBed.createComponent(CollapsibleTextComponent);
    component = fixture.componentInstance;
    fixture.nativeElement.style.display = 'block';
    fixture.nativeElement.style.width = options?.width ?? '240px';
    fixture.componentRef.setInput('text', options?.text ?? LONG_TEXT);
    if (options?.idPrefix !== undefined) {
      fixture.componentRef.setInput('idPrefix', options.idPrefix);
    }
    if (options?.preserveLineBreaks !== undefined) {
      fixture.componentRef.setInput('preserveLineBreaks', options.preserveLineBreaks);
    }
    fixture.detectChanges();

    const wrapper = fixture.nativeElement.querySelector('.overview-wrapper') as HTMLElement;
    const content = fixture.nativeElement.querySelector('.overview') as HTMLElement;
    wrapper.style.fontSize = '14px';
    wrapper.style.lineHeight = '20px';
    content.style.textWrap = 'pretty';
    if (options?.transitionDuration) {
      wrapper.style.setProperty('--transition-duration', options.transitionDuration);
      wrapper.style.setProperty('--ease-out', 'ease-out');
    }
    return { wrapper, content };
  }

  it('keeps visible word positions unchanged when expanding and collapsing', async () => {
    const { wrapper, content } = renderText({
      idPrefix: 'show-overview',
      transitionDuration: '0ms',
    });

    const moreButton = page.getByRole('button', { name: 'more' });
    await expect.element(moreButton).toBeVisible();
    await expect.element(moreButton).toHaveAttribute('aria-expanded', 'false');
    await expect.element(moreButton).toHaveAttribute('aria-controls', component.contentId());
    expect(component.contentId()).toMatch(/^show-overview-\d+$/);
    expect(wrapper.classList.contains('faded')).toBe(true);

    const measureWordRects = (): { word: string; left: number; top: number }[] => {
      const textNode = [...content.childNodes].find(
        (node): node is Text =>
          node.nodeType === Node.TEXT_NODE && (node.textContent?.trim().length ?? 0) > 0,
      );
      if (!textNode) throw new Error('Expected text node');
      const textContent = textNode.textContent ?? '';
      const sampleWords = [
        'Walter',
        'chemistry',
        'struggling',
        'diagnosis',
        'cancer',
        'partners',
        'former',
        'student',
      ];
      return sampleWords.map((word) => {
        const start = textContent.indexOf(word);
        expect(start).toBeGreaterThanOrEqual(0);
        const range = document.createRange();
        range.setStart(textNode, start);
        range.setEnd(textNode, start + word.length);
        const rect = range.getBoundingClientRect();
        return {
          word,
          left: Math.round(rect.left),
          top: Math.round(rect.top),
        };
      });
    };

    const collapsedHeight = wrapper.getBoundingClientRect().height;
    const beforeExpand = measureWordRects();

    await moreButton.click();
    fixture.detectChanges();
    const lessButton = page.getByRole('button', { name: 'less' });
    await expect.element(lessButton).toBeVisible();
    await expect.element(lessButton).toHaveAttribute('aria-expanded', 'true');
    expect(wrapper.classList.contains('faded')).toBe(false);

    expect(measureWordRects()).toEqual(beforeExpand);
    await vi.waitFor(() => {
      expect(wrapper.getBoundingClientRect().height).toBeGreaterThan(collapsedHeight);
    });

    await lessButton.click();
    fixture.detectChanges();
    await expect.element(moreButton).toBeVisible();
    await expect.element(moreButton).toHaveAttribute('aria-expanded', 'false');
    expect(wrapper.classList.contains('faded')).toBe(true);

    expect(measureWordRects()).toEqual(beforeExpand);
    await vi.waitFor(() => {
      expect(Math.round(wrapper.getBoundingClientRect().height)).toBe(Math.round(collapsedHeight));
    });
  });

  it('hides the more button and fade mask when text fits in the collapsed limit', async () => {
    const { wrapper } = renderText({ text: 'A concise two-line overview.' });

    await expect.element(page.getByRole('button', { name: 'more' })).not.toBeInTheDocument();
    expect(wrapper.classList.contains('faded')).toBe(false);
  });

  it('uses a taller collapsed height on tablet and desktop viewports than on mobile', async () => {
    const initialWidth = window.innerWidth;
    const initialHeight = window.innerHeight;
    const veryLongText =
      'Walter White is an overqualified high school chemistry teacher struggling with a recent diagnosis. '.repeat(
        18,
      );

    try {
      await page.viewport(390, 844);
      const { wrapper } = renderText({ text: veryLongText, width: '220px' });
      await expect.element(page.getByRole('button', { name: 'more' })).toBeVisible();
      const mobileCollapsedHeight = Math.round(wrapper.getBoundingClientRect().height);

      await page.viewport(768, 1024);
      fixture.nativeElement.style.width = '480px';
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

  it('collapses medium text on mobile and shows it uncollapsed on tablet and desktop', async () => {
    const initialWidth = window.innerWidth;
    const initialHeight = window.innerHeight;
    const mediumText =
      'Walter White is an overqualified high school chemistry teacher struggling with a recent diagnosis of stage-three lung cancer. ' +
      'Turning to a life of crime, he partners with a former student named Jesse Pinkman to produce and distribute crystal meth ' +
      'to secure his family financial future before he dies, while navigating the dangers of the criminal underworld across Albuquerque ' +
      'and facing escalating consequences from rival cartels and federal investigators.';

    try {
      await page.viewport(390, 844);
      const { wrapper } = renderText({ text: mediumText, width: '220px' });
      await expect.element(page.getByRole('button', { name: 'more' })).toBeVisible();
      expect(wrapper.classList.contains('faded')).toBe(true);

      await page.viewport(768, 1024);
      fixture.nativeElement.style.width = '480px';
      fixture.detectChanges();

      await expect.element(page.getByRole('button', { name: 'more' })).not.toBeInTheDocument();
      expect(wrapper.classList.contains('faded')).toBe(false);
    } finally {
      await page.viewport(initialWidth, initialHeight);
    }
  });

  it('animates height smoothly and clears inline styles after transitionend', async () => {
    const { wrapper } = renderText({ transitionDuration: '60ms' });

    await expect.element(page.getByRole('button', { name: 'more' })).toBeVisible();
    const collapsedHeight = wrapper.getBoundingClientRect().height;
    const toggleButton = (): HTMLButtonElement =>
      fixture.nativeElement.querySelector('.overview-toggle') as HTMLButtonElement;

    toggleButton().click();
    expect(wrapper.style.height).not.toBe('');
    expect(wrapper.style.maxBlockSize).toBe('none');
    fixture.detectChanges();

    await vi.waitFor(() => {
      expect(wrapper.style.height).toBe('');
      expect(wrapper.style.maxBlockSize).toBe('');
      expect(wrapper.getBoundingClientRect().height).toBeGreaterThan(collapsedHeight);
    });

    toggleButton().click();
    expect(wrapper.style.height).not.toBe('');
    expect(wrapper.style.maxBlockSize).toBe('none');
    fixture.detectChanges();

    await vi.waitFor(() => {
      expect(wrapper.style.height).toBe('');
      expect(wrapper.style.maxBlockSize).toBe('');
      expect(Math.round(wrapper.getBoundingClientRect().height)).toBe(Math.round(collapsedHeight));
    });
  });

  it('retargets mid-animation when toggled quickly and leaves no stuck inline styles', async () => {
    const { wrapper } = renderText({ transitionDuration: '120ms' });

    await expect.element(page.getByRole('button', { name: 'more' })).toBeVisible();
    const collapsedHeight = wrapper.getBoundingClientRect().height;

    component.toggle();
    fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve, 30));

    component.toggle();
    fixture.detectChanges();

    await vi.waitFor(() => {
      expect(wrapper.style.height).toBe('');
      expect(wrapper.style.maxBlockSize).toBe('');
      expect(Math.round(wrapper.getBoundingClientRect().height)).toBe(Math.round(collapsedHeight));
    });
  });

  it('toggles immediately without writing inline styles under reduced motion', async () => {
    const { wrapper } = renderText({ transitionDuration: '60ms' });
    const matchMediaSpy = vi.spyOn(window, 'matchMedia').mockReturnValue({
      matches: true,
    } as MediaQueryList);

    try {
      await expect.element(page.getByRole('button', { name: 'more' })).toBeVisible();
      const collapsedHeight = wrapper.getBoundingClientRect().height;

      component.toggle();
      fixture.detectChanges();

      expect(wrapper.style.height).toBe('');
      expect(wrapper.style.maxBlockSize).toBe('');
      expect(wrapper.getBoundingClientRect().height).toBeGreaterThan(collapsedHeight);

      component.toggle();
      fixture.detectChanges();

      expect(wrapper.style.height).toBe('');
      expect(wrapper.style.maxBlockSize).toBe('');
      expect(Math.round(wrapper.getBoundingClientRect().height)).toBe(Math.round(collapsedHeight));
    } finally {
      matchMediaSpy.mockRestore();
    }
  });

  it('updates overflow visibility when container width changes', async () => {
    const mediumText =
      'A medium length description that fits comfortably in six lines on a wider column ' +
      'but wraps beyond six lines when the header narrows on a compact viewport. ' +
      'Additional details about the premise fill out the remaining lines cleanly.';
    renderText({ text: mediumText, width: '240px' });

    await expect.element(page.getByRole('button', { name: 'more' })).toBeVisible();

    fixture.nativeElement.style.width = '900px';
    await expect.element(page.getByRole('button', { name: 'more' })).not.toBeInTheDocument();
  });

  it('resets expansion when text changes and keeps it when unchanged', async () => {
    renderText();

    await page.getByRole('button', { name: 'more' }).click();
    fixture.detectChanges();
    expect(component.isExpanded()).toBe(true);

    fixture.componentRef.setInput('text', LONG_TEXT);
    fixture.detectChanges();
    expect(component.isExpanded()).toBe(true);

    fixture.componentRef.setInput('text', 'A completely different show overview. '.repeat(25));
    fixture.detectChanges();
    expect(component.isExpanded()).toBe(false);
  });

  it('preserves line breaks when preserveLineBreaks is enabled', () => {
    const { content } = renderText({
      text: 'Line one\nLine two',
      preserveLineBreaks: true,
    });

    expect(getComputedStyle(content).whiteSpace).toBe('pre-line');
  });
});
