// auth.guard.ts
// This "guard" protects pages that require the user to be logged in.
// If someone tries to go to /feed without being logged in, they get redirected to /login.

import { Injectable } from '@angular/core';
import { CanActivate, Router } from '@angular/router';
import { AuthService } from '../services/auth.service';

@Injectable({ providedIn: 'root' })
export class AuthGuard implements CanActivate {

  constructor(
    private authService: AuthService,
    private router: Router
  ) {}

  canActivate(): boolean {
    if (this.authService.isLoggedIn()) {
      return true;  // User is logged in, allow access
    } else {
      this.router.navigate(['/login']);  // Not logged in, send to login page
      return false;
    }
  }
}
