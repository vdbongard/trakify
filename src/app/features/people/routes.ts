import { Routes } from '@angular/router';

const routes: Routes = [
  {
    path: 'people/tmdb/:tmdbId',
    loadComponent: () => import('./person.component'),
    title: 'Person - Trakify',
  },
  {
    path: 'people/:person',
    loadComponent: () => import('./person.component'),
    title: 'Person - Trakify',
  },
];

export default routes;
