// follow.service.ts
// Handles Follow / Unfollow actions between users.

import { Injectable } from '@angular/core';
import { HttpClient, HttpHeaders } from '@angular/common/http';
import { Observable } from 'rxjs';
import { AuthService } from './auth.service';
import { environment } from '../../environments/environment';

export interface UserConnection {
  userId: number;
  username: string | null;
  fullName: string | null;
  bio: string | null;
  profilePicUrl: string | null;
  connectedAt: string;
}

@Injectable({ providedIn: 'root' })
export class FollowService {

  private baseUrl = `${environment.apiBaseUrl}/follows`;

  constructor(
    private http: HttpClient,
    private authService: AuthService
  ) {}

  private getHeaders(): HttpHeaders {
    return new HttpHeaders({
      'Content-Type': 'application/json',
      'X-User-Id': String(this.authService.getUserId() ?? 0)
    });
  }

  // Follow a user
  follow(followeeId: number): Observable<any> {
    return this.http.post<any>(
      `${this.baseUrl}/${followeeId}`,
      {},
      { headers: this.getHeaders() }
    );
  }

  // Unfollow a user
  unfollow(followeeId: number): Observable<void> {
    return this.http.delete<void>(
      `${this.baseUrl}/${followeeId}`,
      { headers: this.getHeaders() }
    );
  }

  // Check if current user follows someone
  isFollowing(followerId: number, followeeId: number): Observable<boolean> {
    return this.http.get<boolean>(
      `${this.baseUrl}/status?followerId=${followerId}&followeeId=${followeeId}`
    );
  }

  // Get follower count
  getFollowerCount(userId: number): Observable<number> {
    return this.http.get<number>(`${this.baseUrl}/followers/${userId}/count`);
  }

  // Get following count
  getFollowingCount(userId: number): Observable<number> {
    return this.http.get<number>(`${this.baseUrl}/following/${userId}/count`);
  }

  getFollowers(userId: number): Observable<UserConnection[]> {
    return this.http.get<UserConnection[]>(`${this.baseUrl}/followers/${userId}`);
  }

  getFollowing(userId: number): Observable<UserConnection[]> {
    return this.http.get<UserConnection[]>(`${this.baseUrl}/following/${userId}`);
  }

  // Get suggested users to follow
  getSuggestions(userId: number): Observable<number[]> {
    return this.http.get<number[]>(`${this.baseUrl}/suggestions/${userId}`);
  }
}
