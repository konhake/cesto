import { inject } from '@angular/core';
import { type CanActivateFn, Router } from '@angular/router';
import { AuthService } from './auth.service';

/** Lista, Poupar e Plano familiar pedem conta (quando as contas estão configuradas). */
export const authGuard: CanActivateFn = async (_route, state) => {
  const auth = inject(AuthService);
  const router = inject(Router);
  if (!auth.enabled) return true;
  await auth.whenReady();
  if (auth.signedIn()) return true;
  return router.createUrlTree(['/entrar'], { queryParams: { voltar: state.url } });
};

/** Primeira vez: mostra o "Bem-vindo" antes de tudo. */
export const welcomeGuard: CanActivateFn = () => {
  if (localStorage.getItem('cesto.bem-vindo')) return true;
  return inject(Router).createUrlTree(['/bem-vindo']);
};
