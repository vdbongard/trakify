export function getHorizontalScrollbarHeight(): number {
  if (cachedScrollbarHeight !== undefined) return cachedScrollbarHeight;
  return measureHorizontalScrollbarHeight();
}

export function measureHorizontalScrollbarHeight(): number {
  if (typeof document === 'undefined' || !document.body) return 0;

  const probe = document.createElement('div');
  probe.style.position = 'fixed';
  probe.style.top = '-9999px';
  probe.style.left = '-9999px';
  probe.style.width = '100px';
  probe.style.height = '100px';
  probe.style.overflowX = 'scroll';
  probe.style.overflowY = 'hidden';
  probe.style.visibility = 'hidden';
  probe.style.pointerEvents = 'none';

  document.body.appendChild(probe);
  const height = Math.max(0, probe.offsetHeight - probe.clientHeight);
  probe.remove();

  cachedScrollbarHeight = height;
  return height;
}

let cachedScrollbarHeight: number | undefined;
