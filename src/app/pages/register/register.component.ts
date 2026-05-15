// register.component.ts
import { Component } from '@angular/core';
import { Router } from '@angular/router';
import { AuthService } from '../../services/auth.service';

@Component({
  selector: 'app-register',
  templateUrl: './register.component.html'
})
export class RegisterComponent {

  username: string = '';
  email: string = '';
  password: string = '';
  fullName: string = '';

  loading: boolean = false;
  errorMsg: string = '';
  successMsg: string = '';

  constructor(
    private authService: AuthService,
    private router: Router
  ) {}

  onRegister(): void {
    if (!this.username || !this.email || !this.password || !this.fullName) {
      this.errorMsg = 'Please fill in all fields.';
      return;
    }
    if (this.username.length < 3) {
      this.errorMsg = 'Username must be at least 3 characters.';
      return;
    }
    if (this.password.length < 8) {
      this.errorMsg = 'Password must be at least 8 characters.';
      return;
    }

    this.loading = true;
    this.errorMsg = '';
    this.successMsg = '';

    this.authService.register({
      username: this.username,
      email: this.email,
      password: this.password,
      fullName: this.fullName
    }).subscribe({
      next: () => {
        this.loading = false;
        this.successMsg = 'Account created! Redirecting to login...';
        // Wait 1.5 seconds then go to login
        setTimeout(() => this.router.navigate(['/login']), 1500);
      },
      error: (err) => {
        this.loading = false;
        // ✅ Same fix — messages?.[0] use karo
        this.errorMsg = err?.error?.messages?.[0]
          || err?.error?.message
          || 'Login failed. Check your email and password.';
      }
    });
  }
}
