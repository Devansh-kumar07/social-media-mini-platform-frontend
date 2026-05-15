// notification.service.ts
// Handles getting and marking notifications as read.

import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { BehaviorSubject, Observable, of, tap } from 'rxjs';
import { catchError, map } from 'rxjs/operators';
import { environment } from '../../environments/environment';

export interface Notification {
  notificationId: number;
  userId: number;
  actorId: number | null;
  type: string;
  message: string;
  read: boolean;
  targetId?: number | null;
  targetType?: string | null;
  deepLinkUrl?: string | null;
  createdAt: string;
}

@Injectable({ providedIn: 'root' })
export class NotificationService {

  private baseUrl = `${environment.apiBaseUrl}/notifications`;
  private localNotificationsKey = 'connectsphere_local_notifications';
  private unreadCountSubject = new BehaviorSubject<number>(0);
  unreadCount$ = this.unreadCountSubject.asObservable();

  constructor(private http: HttpClient) {}

  // Get all notifications for a user
  getNotifications(userId: number): Observable<Notification[]> {
    return this.http.get<Notification[]>(`${this.baseUrl}/user/${userId}`).pipe(
      map(remoteNotifications => this.mergeNotifications(remoteNotifications, this.readLocalNotifications(userId))),
      catchError(() => of(this.readLocalNotifications(userId)))
    );
  }

  // Get unread notification count
  getUnreadCount(userId: number): Observable<number> {
    const localUnreadCount = this.readLocalNotifications(userId).filter(notification => !notification.read).length;
    return this.http.get<number>(`${this.baseUrl}/user/${userId}/unread-count`).pipe(
      map(remoteUnreadCount => remoteUnreadCount + localUnreadCount),
      catchError(() => of(localUnreadCount)),
      tap(count => this.unreadCountSubject.next(count))
    );
  }

  // Mark one notification as read
  markAsRead(notificationId: number, userId: number): Observable<Notification> {
    const localNotification = this.findLocalNotification(notificationId, userId);
    if (localNotification) {
      localNotification.read = true;
      this.saveLocalNotifications(
        this.readAllLocalNotifications().map(notification =>
          notification.notificationId === notificationId ? localNotification : notification
        )
      );
      this.unreadCountSubject.next(this.getLocalUnreadCount(userId));
      return of(localNotification);
    }

    return this.http.put<Notification>(
      `${this.baseUrl}/${notificationId}/read?userId=${userId}`,
      {}
    ).pipe(
      tap(() => this.unreadCountSubject.next(Math.max(0, this.unreadCountSubject.value - 1))),
      catchError(() => of({
        notificationId,
        userId,
        actorId: null,
        type: 'LOCAL',
        message: '',
        read: true,
        createdAt: new Date().toISOString()
      }))
    );
  }

  // Mark all notifications as read
  markAllAsRead(userId: number): Observable<void> {
    const updatedLocalNotifications = this.readAllLocalNotifications().map(notification =>
      notification.userId === userId ? { ...notification, read: true } : notification
    );
    this.saveLocalNotifications(updatedLocalNotifications);

    return this.http.put<void>(`${this.baseUrl}/user/${userId}/read-all`, {}).pipe(
      tap(() => this.unreadCountSubject.next(0)),
      catchError(() => {
        this.unreadCountSubject.next(0);
        return of(void 0);
      })
    );
  }

  setUnreadCount(count: number): void {
    this.unreadCountSubject.next(count);
  }

  addLocalNotification(data: {
    userId: number;
    actorId: number | null;
    type: string;
    message: string;
    targetId?: number | null;
    targetType?: string | null;
  }): void {
    const allNotifications = this.readAllLocalNotifications();
    const notification: Notification = {
      notificationId: Date.now(),
      userId: data.userId,
      actorId: data.actorId,
      type: data.type,
      message: data.message,
      read: false,
      targetId: data.targetId ?? null,
      targetType: data.targetType ?? null,
      createdAt: new Date().toISOString()
    };

    allNotifications.unshift(notification);
    this.saveLocalNotifications(allNotifications);
    if (Number(localStorage.getItem('userId')) === data.userId) {
      this.unreadCountSubject.next(this.getLocalUnreadCount(data.userId));
    }
  }

  private mergeNotifications(remoteNotifications: Notification[], localNotifications: Notification[]): Notification[] {
    return [...localNotifications, ...remoteNotifications]
      .sort((left, right) => new Date(right.createdAt).getTime() - new Date(left.createdAt).getTime());
  }

  private findLocalNotification(notificationId: number, userId: number): Notification | undefined {
    return this.readLocalNotifications(userId).find(notification => notification.notificationId === notificationId);
  }

  private getLocalUnreadCount(userId: number): number {
    return this.readLocalNotifications(userId).filter(notification => !notification.read).length;
  }

  private readLocalNotifications(userId: number): Notification[] {
    return this.readAllLocalNotifications().filter(notification => notification.userId === userId);
  }

  private readAllLocalNotifications(): Notification[] {
    const raw = localStorage.getItem(this.localNotificationsKey);
    return raw ? JSON.parse(raw) : [];
  }

  private saveLocalNotifications(notifications: Notification[]): void {
    localStorage.setItem(this.localNotificationsKey, JSON.stringify(notifications));
  }
}
