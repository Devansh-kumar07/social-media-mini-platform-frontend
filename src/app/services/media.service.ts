import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, map } from 'rxjs';
import { environment } from '../../environments/environment';

export interface MediaItem {
  mediaId: number;
  ownerId: number;
  linkedPostId: number | null;
  originalFileName: string;
  contentType: string;
  fileSize: number;
  mediaKind: string;
  story: boolean;
  caption: string;
  viewsCount: number;
  expiresAt: string | null;
  downloadUrl: string;
  createdAt: string;
}

@Injectable({ providedIn: 'root' })
export class MediaService {
  private readonly baseUrl = `${environment.apiBaseUrl}/media`;

  constructor(private http: HttpClient) {}

  uploadStory(ownerId: number, file: File, caption: string): Observable<MediaItem> {
    const formData = new FormData();
    formData.append('ownerId', String(ownerId));
    formData.append('story', 'true');
    formData.append('caption', caption);
    formData.append('file', file);

    return this.http.post<MediaItem>(`${this.baseUrl}/upload`, formData).pipe(
      map(media => this.withAbsoluteUrl(media))
    );
  }

  uploadProfilePicture(ownerId: number, file: File): Observable<MediaItem> {
    const formData = new FormData();
    formData.append('ownerId', String(ownerId));
    formData.append('story', 'false');
    formData.append('file', file);

    return this.http.post<MediaItem>(`${this.baseUrl}/upload`, formData).pipe(
      map(media => this.withAbsoluteUrl(media))
    );
  }

  getActiveStories(): Observable<MediaItem[]> {
    return this.http.get<MediaItem[]>(`${this.baseUrl}/stories/active`).pipe(
      map(items => items.map(item => this.withAbsoluteUrl(item)))
    );
  }

  getMediaByPost(postId: number): Observable<MediaItem[]> {
    return this.http.get<MediaItem[]>(`${this.baseUrl}/post/${postId}`).pipe(
      map(items => items.map(item => this.withAbsoluteUrl(item)))
    );
  }

  viewStory(mediaId: number): Observable<MediaItem> {
    return this.http.post<MediaItem>(`${this.baseUrl}/stories/${mediaId}/view`, {}).pipe(
      map(media => this.withAbsoluteUrl(media))
    );
  }

  deleteStory(mediaId: number, ownerId: number): Observable<void> {
    return this.http.delete<void>(`${this.baseUrl}/stories/${mediaId}?ownerId=${ownerId}`);
  }

  private withAbsoluteUrl(media: MediaItem): MediaItem {
    const downloadUrl = media.downloadUrl.startsWith('http')
      ? media.downloadUrl
      : `${environment.gatewayBaseUrl}${media.downloadUrl}`;

    return { ...media, downloadUrl };
  }
}
