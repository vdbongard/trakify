export const VIRTUAL_KEYBOARD_SETTLE_MS = 1000;
export const VIRTUAL_KEYBOARD_HEIGHT_THRESHOLD_PX = 100;

const NON_TEXT_INPUT_TYPES = new Set([
  'button',
  'checkbox',
  'color',
  'file',
  'hidden',
  'image',
  'radio',
  'range',
  'reset',
  'submit',
]);

export function isCoarsePointerDevice(): boolean {
  return (
    typeof window !== 'undefined' && (window.matchMedia?.('(pointer: coarse)').matches ?? false)
  );
}

export function isTextEntryElement(target: EventTarget | null): target is HTMLElement {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable || target.tagName === 'TEXTAREA') return true;
  if (target.tagName !== 'INPUT') return false;
  const inputType = (target as HTMLInputElement).type.toLowerCase();
  return !NON_TEXT_INPUT_TYPES.has(inputType);
}
