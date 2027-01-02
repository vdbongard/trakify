import { Routes } from '@angular/router';
import peopleRoutes from './features/people/routes';
import showRoutes from './features/shows/routes';
import { loggedIn } from './core/auth/logged-in';
import { devRoutes } from './dev/ui-stress.routes';

export const routes: Routes = [
  ...devRoutes,
  { path: '', redirectTo: 'shows', pathMatch: 'full' },
  {
    path: 'login',
    loadComponent: () => import('./features/login/login.component'),
    title: 'Login - Trakify',
  },
  {
    path: 'redirect',
    loadComponent: () => import('./features/redirect/redirect.component'),
  },
  ...showRoutes,
  ...peopleRoutes,
  {
    path: 'lists',
    loadComponent: () => import('./features/lists/lists.component'),
    canActivate: [loggedIn],
  },
  {
    path: 'statistics',
    loadComponent: () => import('./features/statistics/statistics.component'),
    title: 'Statistics - Trakify',
    canActivate: [loggedIn],
  },
  {
    path: 'settings',
    loadComponent: () => import('./features/settings/settings.component'),
    title: 'Settings - Trakify',
  },
  {
    path: 'about',
    loadComponent: () => import('./features/about/about.component'),
    title: 'About - Trakify',
  },
  {
    path: '**',
    loadComponent: () => import('./features/error/error.component'),
    title: 'Oops - Trakify',
  },
];
