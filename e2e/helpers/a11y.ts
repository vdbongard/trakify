import { expect, type Locator, type Page } from '@playwright/test';

const FOCUSABLE_SELECTOR = [
  'a[href]',
  'area[href]',
  'button:not([disabled])',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  'iframe',
  'summary',
  '[contenteditable]:not([contenteditable="false"])',
  '[tabindex]:not([tabindex="-1"])',
].join(', ');

export async function expectNoAriaHiddenFocusableElements(page: Page): Promise<void> {
  const violations = await page.evaluate((selector) => {
    const candidates = Array.from(document.querySelectorAll<HTMLElement>('[aria-hidden="true"]'));
    const focusableInAriaHidden = new Set<HTMLElement>();

    const isFocusable = (element: HTMLElement): boolean => {
      if (element.matches('[disabled], [inert], [inert] *, [tabindex="-1"]')) return false;
      const style = getComputedStyle(element);
      if (style.display === 'none' || style.visibility === 'hidden') return false;
      return element.matches(selector);
    };

    for (const hidden of candidates) {
      if (isFocusable(hidden)) {
        focusableInAriaHidden.add(hidden);
      }
      for (const descendant of Array.from(hidden.querySelectorAll<HTMLElement>(selector))) {
        if (isFocusable(descendant)) {
          focusableInAriaHidden.add(descendant);
        }
      }
    }

    return Array.from(focusableInAriaHidden).map((element) => element.outerHTML);
  }, FOCUSABLE_SELECTOR);

  expect(violations).toEqual([]);
}

export async function expectNoSearchFieldFocusTrapAnchors(
  page: Page,
  searchInput: Locator,
): Promise<void> {
  await expect(
    page.locator('form', { has: searchInput }).locator('.cdk-focus-trap-anchor'),
  ).toHaveCount(0);
}
