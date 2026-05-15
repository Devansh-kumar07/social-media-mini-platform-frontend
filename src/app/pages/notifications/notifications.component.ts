// notifications.component.ts
import { Component, OnInit } from '@angular/core';
import { NotificationService, Notification } from '../../services/notification.service';
import { AuthService } from '../../services/auth.service';

@Component({
  selector: 'app-notifications',
  templateUrl: './notifications.component.html'
})
export class NotificationsComponent implements OnInit {

  notifications: Notification[] = [];
  loading: boolean = false;
  userId!: number;
  actorNames: Record<number, string> = {};

  constructor(
    private notifService: NotificationService,
    private authService: AuthService
  ) {}

  ngOnInit(): void {
    this.userId = this.authService.getUserId()!;
    this.loadNotifications();
  }

  loadNotifications(): void {
    this.loading = true;
    this.notifService.getNotifications(this.userId).subscribe({
      next: (list) => {
        // Show newest first
        this.notifications = list.sort((a, b) =>
          new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
        );
        this.loadActorNames();
        this.notifService.setUnreadCount(this.notifications.filter(n => !n.read).length);
        this.loading = false;
      },
      error: () => { this.loading = false; }
    });
  }

  markRead(notif: Notification): void {
    if (notif.read) return;
    this.notifService.markAsRead(notif.notificationId, this.userId).subscribe({
      next: () => {
        notif.read = true;
        this.notifService.setUnreadCount(this.notifications.filter(n => !n.read).length);
      },
      error: () => {}
    });
  }

  markAllRead(): void {
    this.notifService.markAllAsRead(this.userId).subscribe({
      next: () => {
        this.notifications.forEach(n => n.read = true);
        this.notifService.setUnreadCount(0);
      },
      error: () => {}
    });
  }

  // Return icon based on notification type
  getIcon(type: string): string {
    switch (type) {
      case 'FOLLOW':  return 'bi-person-plus-fill text-primary';
      case 'LIKE':    return 'bi-heart-fill text-danger';
      case 'COMMENT': return 'bi-chat-fill text-success';
      case 'REPLY':   return 'bi-reply-fill text-info';
      case 'MENTION': return 'bi-at text-info';
      case 'WARNING': return 'bi-exclamation-triangle-fill text-warning';
      default:        return 'bi-bell-fill text-secondary';
    }
  }

  formatTime(iso: string): string {
    const date = new Date(iso);
    const now = new Date();
    const diffMs = now.getTime() - date.getTime();
    const diffMins = Math.floor(diffMs / 60000);
    if (diffMins < 1) return 'just now';
    if (diffMins < 60) return `${diffMins}m ago`;
    const diffHours = Math.floor(diffMins / 60);
    if (diffHours < 24) return `${diffHours}h ago`;
    return date.toLocaleDateString();
  }

  get unreadCount(): number {
    return this.notifications.filter(n => !n.read).length;
  }

  getNotificationText(notif: Notification): string {
    const actorName = notif.actorId ? this.actorNames[notif.actorId] : '';
    if (!actorName) {
      return notif.message;
    }

    switch (notif.type) {
      case 'FOLLOW':
        return `${actorName} started following you`;
      case 'COMMENT':
        return `${actorName} commented on your post`;
      case 'REPLY':
        return `${actorName} replied to your comment`;
      case 'LIKE':
        if ((notif.message || '').toLowerCase().includes('comment')) {
          return `${actorName} liked your comment`;
        }
        return `${actorName} liked your post`;
      case 'MENTION':
        return `${actorName} mentioned you in a post`;
      case 'WARNING':
        return notif.message;
      default:
        return notif.message;
    }
  }

  private loadActorNames(): void {
    const actorIds = [...new Set(
      this.notifications
        .map(notification => notification.actorId)
        .filter((actorId): actorId is number => !!actorId && !this.actorNames[actorId])
    )];

    actorIds.forEach(actorId => {
      this.authService.getUserById(actorId).subscribe({
        next: (user) => {
          this.actorNames[actorId] = user.fullName || user.username;
        },
        error: () => {}
      });
    });
  }
}
