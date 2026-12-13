import { inject } from '@angular/core';
import { Router, Routes } from '@angular/router';

export const routes: Routes = [
  { path: '', pathMatch: 'full', title: 'Filmes · Recine', data: { allMovies: true }, loadComponent: () => import('./features/home/home').then(m => m.Home) },
  { path: 'filmes', pathMatch: 'full', redirectTo: ({ queryParams, fragment }) =>
    inject(Router).createUrlTree(['/'], { queryParams, fragment: fragment ?? undefined }) },
  { path: 'em-cartaz', title: 'Filmes em cartaz · Recine', loadComponent: () => import('./features/home/home').then(m => m.Home) },
  { path: 'quero-assistir', title: 'Quero assistir · Recine', data: { watchlist: true }, loadComponent: () => import('./features/home/home').then(m => m.Home) },
  { path: 'filmes/:id', title: 'Filme · Recine', loadComponent: () => import('./features/movies/movie').then(m => m.MoviePage) },
  { path: 'cinemas', title: 'Cinemas · Recine', loadComponent: () => import('./features/cinemas/cinemas').then(m => m.Cinemas) },
  { path: 'cinemas/:id', title: 'Programação do cinema · Recine', loadComponent: () => import('./features/cinemas/cinema').then(m => m.CinemaPage) },
  { path: 'proximas', title: 'Próximas sessões · Recine', loadComponent: () => import('./features/upcoming/upcoming').then(m => m.Upcoming) },
  { path: 'sobre', title: 'Sobre · Recine', loadComponent: () => import('./features/about/about').then(m => m.About) },
  { path: '**', title: 'Página não encontrada · Recine', loadComponent: () => import('./features/not-found/not-found').then(m => m.NotFound) },
];
