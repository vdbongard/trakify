export function supportsViewTransitionClass(): boolean {
  return (
    typeof CSS !== 'undefined' &&
    typeof CSS.supports === 'function' &&
    CSS.supports('view-transition-class', 'detail-artwork')
  );
}
