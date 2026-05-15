// app.component.ts
// This is the ROOT component — it wraps everything.
// It shows the navbar when logged in, and just the page content otherwise.

import { Component, OnInit } from '@angular/core';
import { Router, NavigationEnd } from '@angular/router';
import { AuthService, UserInfo } from './services/auth.service';
import { NotificationService } from './services/notification.service';
import { filter } from 'rxjs';

@Component({
  selector: 'app-root',    // <app-root> in index.html
  templateUrl: './app.component.html'
})
export class AppComponent implements OnInit {

  currentUser: UserInfo | null = null;
  unreadCount: number = 0;

  constructor(
    public authService: AuthService,
    private notificationService: NotificationService,
    private router: Router
  ) {}

  ngOnInit(): void {
    this.authService.currentUser$.subscribe(user => {
      this.currentUser = user;
      if (!user) {
        this.unreadCount = 0;
      }
    });

    this.notificationService.unreadCount$.subscribe(count => {
      this.unreadCount = count;
    });

    // Update user info whenever route changes (login/logout)
    this.router.events.subscribe(event => {
      if (event instanceof NavigationEnd) {
        if (this.authService.getCurrentUser()) {
          this.loadUnreadCount();
        }
      }
    });

    this.router.events.pipe(
      filter(event => event instanceof NavigationEnd)
    ).subscribe(() => {
      const userId = this.authService.getUserId();
      if (userId) {
        this.authService.getProfile().subscribe({ error: () => {} });
      }
    });

    this.currentUser = this.authService.getCurrentUser();
    if (this.authService.getCurrentUser()) {
      this.loadUnreadCount();
    }
  }

  loadUnreadCount(): void {
    const userId = this.authService.getUserId();
    if (!userId) return;
    this.notificationService.getUnreadCount(userId).subscribe({
      next: (count) => this.unreadCount = count,
      error: () => this.unreadCount = 0
    });
  }

  goToProfile(): void {
    const userId = this.authService.getUserId();
    if (userId) {
      this.router.navigate(['/profile', userId]);
    }
  }

  logout(): void {
    this.authService.logout();
  }

  isLoggedIn(): boolean {
    return this.authService.isLoggedIn();
  }

  canOpenNotifications(): boolean {
    return this.authService.canInteract();
  }

  // Helper: first letter of name for avatar
  getInitial(user: UserInfo | null): string {
    if (!user) return '?';
    return (user.fullName || user.username || '?')[0].toUpperCase();
  }

  hasProfilePicture(user: UserInfo | null): boolean {
    return !!user?.profilePicUrl;
  }
}
