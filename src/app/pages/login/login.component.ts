import { Component } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { AuthService } from '../../services/auth.service';

type AuthViewMode = 'login' | 'forgot' | 'reset';

@Component({
  selector: 'app-login',
  templateUrl: './login.component.html'
})
export class LoginComponent {
  loginMode: 'user' | 'admin' = 'user';
  viewMode: AuthViewMode = 'login';

  email: string = '';
  password: string = '';
  newPassword: string = '';
  confirmPassword: string = '';
  resetToken: string = '';

  loading: boolean = false;
  errorMsg: string = '';
  successMsg: string = '';

  constructor(
    private authService: AuthService,
    private route: ActivatedRoute,
    private router: Router
  ) {
    if (this.authService.isLoggedIn() && this.router.url !== '/reset-password') {
      this.router.navigate(['/feed']);
      return;
    }

    this.route.queryParamMap.subscribe(params => {
      const oauthPayload = params.get('oauth2');
      const token = params.get('token');

      if (oauthPayload) {
        const success = this.authService.handleGoogleLoginCallback(oauthPayload);
        if (success) {
          this.router.navigate(['/feed']);
          return;
        }

        this.errorMsg = 'Google login failed. Please try again.';
      }

      if (this.router.url.startsWith('/reset-password')) {
        this.viewMode = 'reset';
        this.resetToken = token || '';
        if (!this.resetToken) {
          this.errorMsg = 'Reset token missing. Please use the email link again.';
        }
      }
    });
  }

  onLogin(): void {
    if (!this.email || !this.password) {
      this.errorMsg = 'Please enter email and password.';
      return;
    }

    this.loading = true;
    this.errorMsg = '';
    this.successMsg = '';

    this.authService.login({ email: this.email, password: this.password }).subscribe({
      next: () => {
        this.loading = false;
        this.router.navigate(['/feed']);
      },
      error: (err) => {
        this.loading = false;
        this.errorMsg = err?.error?.errors?.[0] || err?.error?.message || 'Login failed. Check your email and password.';
      }
    });
  }

  onForgotPassword(): void {
    if (!this.email) {
      this.errorMsg = 'Please enter your email.';
      return;
    }

    this.loading = true;
    this.errorMsg = '';
    this.successMsg = '';

    this.authService.requestPasswordReset(this.email).subscribe({
      next: (response) => {
        this.loading = false;
        this.successMsg = response.message;
      },
      error: (err) => {
        this.loading = false;
        this.errorMsg = err?.error?.errors?.[0] || 'Could not send reset link.';
      }
    });
  }

  onResetPassword(): void {
    if (!this.resetToken) {
      this.errorMsg = 'Reset token missing. Please use the email link again.';
      return;
    }

    if (!this.newPassword || !this.confirmPassword) {
      this.errorMsg = 'Please enter and confirm the new password.';
      return;
    }

    if (this.newPassword.length < 8) {
      this.errorMsg = 'New password must be at least 8 characters.';
      return;
    }

    if (this.newPassword !== this.confirmPassword) {
      this.errorMsg = 'Passwords do not match.';
      return;
    }

    this.loading = true;
    this.errorMsg = '';
    this.successMsg = '';

    this.authService.resetPassword(this.resetToken, this.newPassword).subscribe({
      next: (response) => {
        this.loading = false;
        this.successMsg = response.message + '. Please sign in now.';
        this.password = '';
        this.newPassword = '';
        this.confirmPassword = '';
        this.viewMode = 'login';
        this.router.navigate(['/login']);
      },
      error: (err) => {
        this.loading = false;
        this.errorMsg = err?.error?.errors?.[0] || 'Could not reset password.';
      }
    });
  }

  onGoogleLogin(): void {
    this.errorMsg = '';
    this.successMsg = '';
    this.authService.startGoogleLogin();
  }

  switchMode(mode: 'user' | 'admin'): void {
    this.loginMode = mode;
    this.errorMsg = '';
    this.successMsg = '';
    this.password = '';

    if (mode === 'admin') {
      this.email = 'admin@connectsphere.local';
      return;
    }

    this.email = '';
  }

  switchViewMode(mode: AuthViewMode): void {
    this.viewMode = mode;
    this.errorMsg = '';
    this.successMsg = '';
    this.password = '';
    this.newPassword = '';
    this.confirmPassword = '';

    if (mode !== 'reset' && this.router.url.startsWith('/reset-password')) {
      this.router.navigate(['/login']);
    }
  }
}
