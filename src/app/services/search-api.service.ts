import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment';

export interface HashtagResult {
  tag: string;
  usageCount: number;
  lastUsedAt: string;
}

@Injectable({ providedIn: 'root' })
export class SearchApiService {
  private baseUrl = `${environment.apiBaseUrl}/search`;

  constructor(private http: HttpClient) {}

  getTrendingHashtags(limit: number = 5): Observable<HashtagResult[]> {
    return this.http.get<HashtagResult[]>(`${this.baseUrl}/hashtags/trending?limit=${limit}`);
  }

  searchHashtags(query: string): Observable<HashtagResult[]> {
    return this.http.get<HashtagResult[]>(`${this.baseUrl}/hashtags?q=${encodeURIComponent(query)}`);
  }
}
