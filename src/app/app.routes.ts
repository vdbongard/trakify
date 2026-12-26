import { Routes } from '@angular/router';
import peopleRoutes from './pages/people/routes';
import showRoutes from './pages/shows/routes';
import { loggedIn } from '@shared/guards/logged-in';
import { devRoutes } from './dev/ui-stress.routes';

export const routes: Routes = [
  ...devRoutes,
  { path: '', redirectTo: 'shows', pathMatch: 'full' },
  {
    path: 'login',
    loadComponent: () => import('./pages/login/login.component'),
    title: 'Login - Trakify',
  },
  {
    path: 'redirect',
    loadComponent: () => import('./pages/redirect/redirect.component'),
  },
  ...showRoutes,
  ...peopleRoutes,
  {
    path: 'lists',
    loadComponent: () => import('./pages/lists/lists.component'),
    canActivate: [loggedIn],
  },
  {
    path: 'statistics',
    loadComponent: () => import('./pages/statistics/statistics.component'),
    title: 'Statistics - Trakify',
    canActivate: [loggedIn],
  },
  {
    path: 'settings',
    loadComponent: () => import('./pages/settings/settings.component'),
    title: 'Settings - Trakify',
  },
  {
    path: 'about',
    loadComponent: () => import('./pages/about/about.component'),
    title: 'About - Trakify',
  },
  {
    path: '**',
    loadComponent: () => import('./pages/error/error.component'),
    title: 'Oops - Trakify',
  },
];
