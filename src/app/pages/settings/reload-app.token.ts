import { InjectionToken } from '@angular/core';

export const RELOAD_APP = new InjectionToken<() => void>('RELOAD_APP', {
  providedIn: 'root',
  factory: () => (): void => {
    window.location.reload();
  },
});
