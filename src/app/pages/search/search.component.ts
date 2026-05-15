// search.component.ts
import { Component } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { AuthService, UserInfo } from '../../services/auth.service';
import { PostService, Post } from '../../services/post.service';
import { RichTextSegment, parseRichText } from '../../utils/rich-text.util';

interface SearchUserResult {
  userId: number;
  username: string;
  fullName: string;
  profilePicUrl?: string | null;
  role?: string;
}

interface SearchPostUI extends Post {
  authorName?: string;
  authorProfilePicUrl?: string | null;
}

@Component({
  selector: 'app-search',
  templateUrl: './search.component.html'
})
export class SearchComponent {

  query: string = '';
  searchMode: 'users' | 'posts' = 'users';

  userResults: SearchUserResult[] = [];
  postResults: SearchPostUI[] = [];
  loading: boolean = false;
  hasSearched: boolean = false;
  roleActionLoadingUserId: number | null = null;

  constructor(
    private postService: PostService,
    private authService: AuthService,
    private route: ActivatedRoute,
    private router: Router
  ) {
    this.route.queryParamMap.subscribe(params => {
      const mode = params.get('mode');
      const q = params.get('q');

      if (mode === 'users' || mode === 'posts') {
        this.searchMode = mode;
      }

      if (q) {
        this.query = q;
        this.onSearch();
      }
    });
  }

  onSearch(): void {
    if (!this.query.trim()) return;
    this.loading = true;
    this.hasSearched = true;
    this.userResults = [];
    this.postResults = [];

    if (this.searchMode === 'users') {
      // Search in auth-service (by username/fullName)
      this.authService.searchUsers(this.query).subscribe({
        next: (page) => {
          this.userResults = page.content || [];
          this.loading = false;
        },
        error: () => { this.loading = false; }
      });
    } else {
      this.postService.searchPosts(this.query).subscribe({
        next: (page) => {
          this.postResults = (page.content || []).map(post => ({
            ...post,
            authorName: `User #${post.authorId}`,
            authorProfilePicUrl: null
          }));
          this.loadPostAuthorDetails();
          this.loading = false;
        },
        error: () => { this.loading = false; }
      });
    }
  }

  goToProfile(userId: number): void {
    this.router.navigate(['/profile', userId]);
  }

  getInitial(name: string | null | undefined): string {
    return name ? name[0].toUpperCase() : '?';
  }

  getRichTextSegments(value: string | null | undefined): RichTextSegment[] {
    return parseRichText(value);
  }

  hasImageAvatar(url: string | null | undefined): boolean {
    return !!url;
  }

  switchMode(mode: 'users' | 'posts'): void {
    this.searchMode = mode;
    this.userResults = [];
    this.postResults = [];
    this.hasSearched = false;
    if (this.query.trim()) this.onSearch();
  }

  isAdmin(): boolean {
    return this.authService.canManageRoles();
  }

  makeAdmin(user: SearchUserResult, event: Event): void {
    event.stopPropagation();
    this.roleActionLoadingUserId = user.userId;
    this.authService.updateUserRole(user.userId, { role: 'ADMIN' }).subscribe({
      next: (updatedUser) => {
        this.userResults = this.userResults.map(item => item.userId === user.userId
          ? { ...item, role: updatedUser.role, profilePicUrl: updatedUser.profilePicUrl }
          : item);
        this.roleActionLoadingUserId = null;
      },
      error: () => {
        this.roleActionLoadingUserId = null;
      }
    });
  }

  removeAdmin(user: SearchUserResult, event: Event): void {
    event.stopPropagation();
    this.roleActionLoadingUserId = user.userId;
    this.authService.updateUserRole(user.userId, { role: 'USER' }).subscribe({
      next: (updatedUser) => {
        this.userResults = this.userResults.map(item => item.userId === user.userId
          ? { ...item, role: updatedUser.role, profilePicUrl: updatedUser.profilePicUrl }
          : item);
        this.roleActionLoadingUserId = null;
      },
      error: () => {
        this.roleActionLoadingUserId = null;
      }
    });
  }

  onMentionClick(username: string, event?: Event): void {
    event?.stopPropagation();
    this.authService.searchUsers(username).subscribe({
      next: (page) => {
        const matchedUser = (page.content || []).find((user: UserInfo) => user.username?.toLowerCase() === username.toLowerCase());
        if (matchedUser) {
          this.goToProfile(matchedUser.userId);
        }
      },
      error: () => {}
    });
  }

  onHashtagClick(tag: string, event?: Event): void {
    event?.stopPropagation();
    this.searchMode = 'posts';
    this.query = tag.startsWith('#') ? tag : `#${tag}`;
    this.onSearch();
  }

  private loadPostAuthorDetails(): void {
    const authorIds = [...new Set(this.postResults.map(post => post.authorId))];
    authorIds.forEach(authorId => {
      this.authService.getUserById(authorId).subscribe({
        next: (user) => {
          this.postResults = this.postResults.map(post => post.authorId === authorId
            ? {
                ...post,
                authorName: user.fullName || user.username,
                authorProfilePicUrl: user.profilePicUrl
              }
            : post);
        },
        error: () => {}
      });
    });
  }
}
