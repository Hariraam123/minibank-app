import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AuthService } from '../services/auth.service';

export const authGuard: CanActivateFn = (route) => {
  const auth = inject(AuthService);
  const router = inject(Router);

  if (!auth.current) {
    return router.createUrlTree(['/login']);
  }

  const allowedRoles = route.data['roles'] as Array<'customer' | 'employee'> | undefined;
  if (allowedRoles && !allowedRoles.includes(auth.current.role)) {
    return router.createUrlTree([auth.current.role === 'customer' ? '/my-banking' : '/dashboard']);
  }

  return true;
};
