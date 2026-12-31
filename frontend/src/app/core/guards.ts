import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AuthService } from './auth.service';
import { User } from './models';

export const authGuard: CanActivateFn = (_route, state) =>
  inject(AuthService).token !== null || inject(Router).createUrlTree(['/login'], { queryParams: { returnUrl: state.url } });

export const roleGuard = (role: User['role']): CanActivateFn => () =>
  inject(AuthService).user()?.role === role || inject(Router).createUrlTree(['/workspaces']);
