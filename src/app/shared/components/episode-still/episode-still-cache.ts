import { signal } from '@angular/core';

export const paintedStills = signal<ReadonlySet<string>>(new Set());

export function resetPaintedStills(): void {
  paintedStills.set(new Set());
}
