import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { BehaviorSubject, Observable, switchMap, tap } from 'rxjs';
import { Router } from '@angular/router';
import { MediaService } from './media.service';
import { environment } from '../../environments/environment';

export interface RegisterRequest {
  username: string;
  email: string;
  password: string;
  fullName: string;
}

export interface LoginRequest {
  email: string;
  password: string;
}

export interface UserInfo {
  userId: number;
  username: string;
  email: string;
  fullName: string;
  bio: string | null;
  profilePicUrl: string | null;
  role: string;
  provider?: string;
  active: boolean;
  createdAt?: string;
}

export interface UpdateProfileRequest {
  username?: string | null;
  email?: string | null;
  fullName?: string | null;
  bio?: string | null;
  profilePicUrl?: string | null;
}

export interface UpdateUserRoleRequest {
  role: 'ADMIN' | 'USER' | 'GUEST';
}

export interface AuthResponse {
  accessToken: string;
  tokenType: string;
  expiresAt: string;
  user: UserInfo;
}

export interface SimpleMessageResponse {
  message: string;
}

@Injectable({
  providedIn: 'root'
})
export class AuthService {
  private apiUrl = `${environment.apiBaseUrl}/auth`;
  private gatewayBaseUrl = environment.gatewayBaseUrl;
  private currentUserSubject = new BehaviorSubject<UserInfo | null>(this.readStoredUser());
  currentUser$ = this.currentUserSubject.asObservable();

  constructor(
    private http: HttpClient,
    private mediaService: MediaService,
    private router: Router
  ) {}

  register(data: RegisterRequest): Observable<UserInfo> {
    return this.http.post<UserInfo>(`${this.apiUrl}/register`, data).pipe(
      tap(user => this.normalizeUserProfilePicture(user))
    );
  }

  login(data: LoginRequest): Observable<AuthResponse> {
    return this.http.post<AuthResponse>(`${this.apiUrl}/login`, data).pipe(
      tap(response => this.storeAuthResponse(response))
    );
  }

  requestPasswordReset(email: string): Observable<SimpleMessageResponse> {
    return this.http.post<SimpleMessageResponse>(`${this.apiUrl}/forgot-password`, { email });
  }

  resetPassword(token: string, newPassword: string): Observable<SimpleMessageResponse> {
    return this.http.post<SimpleMessageResponse>(`${this.apiUrl}/reset-password`, { token, newPassword });
  }

  startGoogleLogin(): void {
    window.location.href = `${this.gatewayBaseUrl}/oauth2/authorization/google`;
  }

  handleGoogleLoginCallback(encodedPayload: string): boolean {
    try {
      const normalized = encodedPayload.replace(/-/g, '+').replace(/_/g, '/');
      const padded = normalized + '='.repeat((4 - (normalized.length % 4)) % 4);
      const decodedJson = atob(padded);
      const response = JSON.parse(decodedJson) as AuthResponse;
      this.storeAuthResponse(response);
      return true;
    } catch {
      return false;
    }
  }

  logout(): void {
    this.clearStoredAuth();
    this.currentUserSubject.next(null);
    this.router.navigate(['/login']);
  }

  isLoggedIn(): boolean {
    return !!localStorage.getItem('accessToken');
  }

  hasRole(role: 'ADMIN' | 'USER' | 'GUEST'): boolean {
    return (this.getCurrentUser()?.role || '').toUpperCase() === role;
  }

  isAdmin(): boolean {
    return this.hasRole('ADMIN');
  }

  isRegisteredUser(): boolean {
    return this.isLoggedIn() && !this.hasRole('GUEST');
  }

  canInteract(): boolean {
    return this.isRegisteredUser();
  }

  canManageRoles(): boolean {
    return this.isAdmin();
  }

  getToken(): string | null {
    return localStorage.getItem('accessToken');
  }

  getUserId(): number | null {
    const id = localStorage.getItem('userId');
    return id ? Number(id) : null;
  }

  getCurrentUser(): UserInfo | null {
    return this.currentUserSubject.value;
  }

  getUserById(userId: number): Observable<UserInfo> {
    return this.http.get<UserInfo>(`${this.apiUrl}/users/${userId}`).pipe(
      tap(user => this.normalizeUserProfilePicture(user))
    );
  }

  getProfile(): Observable<UserInfo> {
    return this.http.get<UserInfo>(`${this.apiUrl}/profile`).pipe(
      tap(user => this.normalizeUserProfilePicture(user)),
      tap(user => this.storeUser(user))
    );
  }

  updateProfile(data: UpdateProfileRequest): Observable<UserInfo> {
    return this.http.put<UserInfo>(`${this.apiUrl}/profile`, data).pipe(
      tap(user => this.normalizeUserProfilePicture(user)),
      tap(user => this.storeUser(user))
    );
  }

  updateUserRole(userId: number, data: UpdateUserRoleRequest): Observable<UserInfo> {
    return this.http.put<UserInfo>(`${this.apiUrl}/admin/users/${userId}/role`, data).pipe(
      tap(user => this.normalizeUserProfilePicture(user)),
      tap(user => {
        const currentUser = this.getCurrentUser();
        if (currentUser?.userId === user.userId) {
          this.storeUser(user);
        }
      })
    );
  }

  uploadProfilePicture(file: File): Observable<UserInfo> {
    const formData = new FormData();
    formData.append('file', file);

    return this.http.post<UserInfo>(`${this.apiUrl}/profile/picture`, formData).pipe(
      tap(user => this.normalizeUserProfilePicture(user)),
      tap(user => this.storeUser(user))
    );
  }

  uploadProfilePictureWithFallback(file: File): Observable<UserInfo> {
    const currentUser = this.getCurrentUser();
    if (!currentUser) {
      throw new Error('User not logged in');
    }

    return this.mediaService.uploadProfilePicture(currentUser.userId, file).pipe(
      switchMap(media =>
        this.updateProfile({
          username: currentUser.username,
          email: currentUser.email,
          fullName: currentUser.fullName,
          bio: currentUser.bio,
          profilePicUrl: media.downloadUrl
        })
      )
    );
  }

  searchUsers(query: string): Observable<any> {
    return this.http.get<any>(`${this.apiUrl}/search?q=${encodeURIComponent(query)}&size=10`);
  }

  private readStoredUser(): UserInfo | null {
    const raw = localStorage.getItem('userInfo');
    if (!raw) {
      return null;
    }

    const user = JSON.parse(raw) as UserInfo;
    this.normalizeUserProfilePicture(user);
    return user;
  }

  private storeUser(user: UserInfo): void {
    this.normalizeUserProfilePicture(user);
    localStorage.setItem('userInfo', JSON.stringify(user));
    localStorage.setItem('userId', String(user.userId));
    this.currentUserSubject.next(user);
  }

  private storeAuthResponse(response: AuthResponse): void {
    this.normalizeUserProfilePicture(response.user);
    localStorage.setItem('accessToken', response.accessToken);
    localStorage.setItem('userId', String(response.user.userId));
    localStorage.setItem('userInfo', JSON.stringify(response.user));
    this.currentUserSubject.next(response.user);
  }

  private clearStoredAuth(): void {
    localStorage.removeItem('accessToken');
    localStorage.removeItem('userId');
    localStorage.removeItem('userInfo');
  }

  private normalizeUserProfilePicture(user: UserInfo): void {
    if (!user.profilePicUrl) {
      return;
    }

    if (user.profilePicUrl.startsWith('http://') || user.profilePicUrl.startsWith('https://')) {
      return;
    }

    if (user.profilePicUrl.startsWith('/')) {
      user.profilePicUrl = `${this.gatewayBaseUrl}${user.profilePicUrl}`;
    }
  }
}
