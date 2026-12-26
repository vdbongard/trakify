export function createViewTransitionVisibilityObserver(
  getElement: () => HTMLElement | undefined,
  getTransitionName: () => string,
): IntersectionObserver {
  return new IntersectionObserver((entries) => {
    for (const entry of entries) {
      const style = getElement()?.style;
      if (!style) continue;
      const transitionName = getTransitionName();
      if (entry.isIntersecting && transitionName) {
        style.setProperty('view-transition-name', transitionName);
      } else {
        style.removeProperty('view-transition-name');
      }
    }
  });
}
