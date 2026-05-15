// post.service.ts
// This service handles Posts, Comments, and Reactions (likes).

import { Injectable } from '@angular/core';
import { HttpClient, HttpHeaders } from '@angular/common/http';
import { Observable, map } from 'rxjs';
import { AuthService } from './auth.service';
import { environment } from '../../environments/environment';

// ── Type definitions ─────────────────────────────────────────────────────────

export interface Post {
  postId: number;
  authorId: number;
  content: string;
  visibility: string;
  mediaUrls: string[];
  likesCount: number;
  commentsCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface PageResponse<T> {
  content: T[];
  totalElements: number;
  totalPages: number;
  number: number;    // current page number
  size: number;
  last: boolean;
}

export interface Comment {
  commentId: number;
  postId: number;
  authorId: number;
  content: string;
  likesCount: number;
  createdAt: string;
  replies: Comment[];
}

export interface ReactionSummaryResponse {
  targetId: number;
  targetType: string;
  totalCount: number;
  reactionCounts: Record<string, number>;
}

export interface ReactionResponse {
  reactionId: number;
  userId: number;
  targetId: number;
  targetType: string;
  reactionType: string;
  createdAt: string;
}

// ── Service ──────────────────────────────────────────────────────────────────
@Injectable({ providedIn: 'root' })
export class PostService {

  private baseUrl = environment.apiBaseUrl;
  private gatewayBaseUrl = environment.gatewayBaseUrl;

  constructor(
    private http: HttpClient,
    private authService: AuthService
  ) {}

  // Helper: build HTTP headers with the logged-in user's ID
  // Backend uses X-User-Id header to know who is making the request
  private getAuthHeaders(): HttpHeaders {
    const userId = this.authService.getUserId();
    return new HttpHeaders({
      'X-User-Id': String(userId ?? 0)
    });
  }

  private getJsonHeaders(): HttpHeaders {
    return this.getAuthHeaders().set('Content-Type', 'application/json');
  }

  // ── Posts ────────────────────────────────────────────────────────────────

  // Get the public feed (all posts, newest first)
  getPublicFeed(page: number = 0): Observable<PageResponse<Post>> {
    return this.http.get<PageResponse<Post>>(
      `${this.baseUrl}/posts/feed?page=${page}&size=10&sort=createdAt,desc`
    ).pipe(map(response => this.normalizePageResponse(response)));
  }

  // Get personalized feed (posts from people you follow)
  getPersonalizedFeed(userId: number, page: number = 0): Observable<PageResponse<Post>> {
    return this.http.get<PageResponse<Post>>(
      `${this.baseUrl}/posts/feed/user/${userId}?page=${page}&size=10&sort=createdAt,desc`
    ).pipe(map(response => this.normalizePageResponse(response)));
  }

  // Get posts by a specific user
  getPostsByUser(userId: number, page: number = 0): Observable<PageResponse<Post>> {
    return this.http.get<PageResponse<Post>>(
      `${this.baseUrl}/posts/user/${userId}?page=${page}&size=10&sort=createdAt,desc`
    ).pipe(map(response => this.normalizePageResponse(response)));
  }

  searchPosts(query: string, page: number = 0): Observable<PageResponse<Post>> {
    return this.http.get<PageResponse<Post>>(
      `${this.baseUrl}/posts/search?q=${encodeURIComponent(query)}&page=${page}&size=20&sort=createdAt,desc`
    ).pipe(map(response => this.normalizePageResponse(response)));
  }

  // Create a new post
  createPost(content: string): Observable<Post> {
    const body = { content, visibility: 'PUBLIC' };
    return this.http.post<Post>(`${this.baseUrl}/posts`, body, { headers: this.getJsonHeaders() })
      .pipe(map(post => this.normalizePost(post)));
  }

  createPostWithMedia(content: string, files: File[]): Observable<Post> {
    const formData = new FormData();
    const trimmedContent = content.trim();
    if (trimmedContent) {
      formData.append('content', trimmedContent);
    }
    formData.append('visibility', 'PUBLIC');
    files.forEach(file => formData.append('files', file));

    return this.http.post<Post>(`${this.baseUrl}/posts/with-media`, formData, {
      headers: this.getAuthHeaders()
    }).pipe(map(post => this.normalizePost(post)));
  }

  // Update an existing post
  updatePost(postId: number, content: string): Observable<Post> {
    const body = { content };
    return this.http.put<Post>(`${this.baseUrl}/posts/${postId}`, body, { headers: this.getJsonHeaders() })
      .pipe(map(post => this.normalizePost(post)));
  }

  // Delete a post
  deletePost(postId: number): Observable<void> {
    return this.http.delete<void>(
      `${this.baseUrl}/posts/${postId}`,
      { headers: this.getAuthHeaders() }
    );
  }

  adminDeletePost(postId: number): Observable<void> {
    return this.http.delete<void>(
      `${this.baseUrl}/reports/admin/posts/${postId}`,
      { headers: this.getAuthHeaders() }
    );
  }

  // ── Comments ─────────────────────────────────────────────────────────────

  // Get all comments for a post
  getComments(postId: number): Observable<Comment[]> {
    return this.http.get<Comment[]>(`${this.baseUrl}/comments/post/${postId}`);
  }

  // Add a comment to a post
  addComment(postId: number, content: string): Observable<Comment> {
    const body = { content };
    return this.http.post<Comment>(
      `${this.baseUrl}/comments/post/${postId}`,
      body,
      { headers: this.getJsonHeaders() }
    );
  }

  // Delete a comment
  deleteComment(commentId: number): Observable<void> {
    return this.http.delete<void>(
      `${this.baseUrl}/comments/${commentId}`,
      { headers: this.getAuthHeaders() }
    );
  }

  adminDeleteComment(commentId: number): Observable<void> {
    return this.http.delete<void>(
      `${this.baseUrl}/reports/admin/comments/${commentId}`,
      { headers: this.getAuthHeaders() }
    );
  }

  // ── Reactions (Likes) ────────────────────────────────────────────────────

  // Like a post
  likePost(postId: number): Observable<any> {
    const body = { targetId: postId, targetType: 'POST', reactionType: 'LIKE' };
    return this.http.post<any>(
      `${this.baseUrl}/reactions`,
      body,
      { headers: this.getJsonHeaders() }
    );
  }

  // Unlike a post
  unlikePost(postId: number): Observable<void> {
    return this.http.delete<void>(
      `${this.baseUrl}/reactions/POST/${postId}`,
      { headers: this.getAuthHeaders() }
    );
  }

  getReactionSummary(postId: number): Observable<ReactionSummaryResponse> {
    return this.http.get<ReactionSummaryResponse>(
      `${this.baseUrl}/reactions/summary?targetId=${postId}&targetType=POST`
    );
  }

  getMyReactions(): Observable<ReactionResponse[]> {
    const userId = this.authService.getUserId();
    return this.http.get<ReactionResponse[]>(`${this.baseUrl}/reactions/user/${userId ?? 0}`);
  }

  private normalizePageResponse(response: PageResponse<Post>): PageResponse<Post> {
    return {
      ...response,
      content: (response.content || []).map(post => this.normalizePost(post))
    };
  }

  private normalizePost(post: Post): Post {
    return {
      ...post,
      mediaUrls: (post.mediaUrls || []).map(url => this.normalizeUrl(url))
    };
  }

  private normalizeUrl(url: string): string {
    if (!url) {
      return url;
    }

    if (url.startsWith('http://') || url.startsWith('https://') || url.startsWith('data:')) {
      return url;
    }

    if (url.startsWith('/')) {
      return `${this.gatewayBaseUrl}${url}`;
    }

    return url;
  }
}
