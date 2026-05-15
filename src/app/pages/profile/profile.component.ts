// profile.component.ts
// Shows a user's profile: their info, post count, followers, following, and their posts.

import { Component, OnInit } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { AuthService, UpdateProfileRequest, UserInfo } from '../../services/auth.service';
import { PostService, Post } from '../../services/post.service';
import { FollowService, UserConnection } from '../../services/follow.service';
import { RichTextSegment, parseRichText } from '../../utils/rich-text.util';

@Component({
  selector: 'app-profile',
  templateUrl: './profile.component.html'
})
export class ProfileComponent implements OnInit {

  profileUser: UserInfo | null = null;
  currentUser: UserInfo | null = null;

  posts: Post[] = [];
  followerCount: number = 0;
  followingCount: number = 0;
  postCount: number = 0;
  isFollowing: boolean = false;

  loading: boolean = false;
  followLoading: boolean = false;
  profileSaveLoading: boolean = false;
  pictureUploadLoading: boolean = false;
  connectionsLoading: boolean = false;

  isOwnProfile: boolean = false;
  profileUserId!: number;
  editingBio: boolean = false;
  usernameDraft: string = '';
  emailDraft: string = '';
  fullNameDraft: string = '';
  bioDraft: string = '';
  profileError: string = '';
  connectionsModalOpen: boolean = false;
  connectionsTitle: string = '';
  connections: UserConnection[] = [];
  selectedProfilePictureName: string = '';
  roleActionLoading: boolean = false;

  constructor(
    private route: ActivatedRoute,
    private router: Router,
    private authService: AuthService,
    private postService: PostService,
    private followService: FollowService
  ) {}

  ngOnInit(): void {
    this.currentUser = this.authService.getCurrentUser();

    // Get userId from the URL (/profile/:userId)
    this.route.params.subscribe(params => {
      this.profileUserId = Number(params['userId']);
      this.isOwnProfile = (this.profileUserId === this.authService.getUserId());
      this.connectionsModalOpen = false;
      this.loadProfile();
    });
  }

  loadProfile(): void {
    this.loading = true;

    // Load user info
    this.authService.getUserById(this.profileUserId).subscribe({
      next: (user) => {
        this.profileUser = user;
        this.usernameDraft = user.username || '';
        this.emailDraft = user.email || '';
        this.fullNameDraft = user.fullName || '';
        this.bioDraft = user.bio || '';
        this.loading = false;
      },
      error: () => { this.loading = false; }
    });

    // Load posts
    this.postService.getPostsByUser(this.profileUserId).subscribe({
      next: (page) => {
        this.posts = page.content;
        this.postCount = page.totalElements;
      },
      error: () => {}
    });

    // Load follower / following counts
    this.followService.getFollowerCount(this.profileUserId).subscribe({
      next: (count) => this.followerCount = count,
      error: () => {}
    });

    this.followService.getFollowingCount(this.profileUserId).subscribe({
      next: (count) => this.followingCount = count,
      error: () => {}
    });

    // Check if current user follows this profile (only if not own profile)
    if (!this.isOwnProfile && this.authService.getUserId()) {
      this.followService.isFollowing(this.authService.getUserId()!, this.profileUserId).subscribe({
        next: (result) => this.isFollowing = result,
        error: () => {}
      });
    }
  }

  toggleFollow(): void {
    if (!this.currentUser) {
      this.router.navigate(['/login']);
      return;
    }
    this.followLoading = true;

    if (this.isFollowing) {
      this.followService.unfollow(this.profileUserId).subscribe({
        next: () => {
          this.isFollowing = false;
          this.followerCount = Math.max(0, this.followerCount - 1);
          this.followLoading = false;
        },
        error: () => { this.followLoading = false; }
      });
    } else {
      this.followService.follow(this.profileUserId).subscribe({
        next: () => {
          this.isFollowing = true;
          this.followerCount++;
          this.followLoading = false;
        },
        error: () => { this.followLoading = false; }
      });
    }
  }

  startEditBio(): void {
    this.editingBio = true;
    this.profileError = '';
    this.usernameDraft = this.profileUser?.username || '';
    this.emailDraft = this.profileUser?.email || '';
    this.fullNameDraft = this.profileUser?.fullName || '';
    this.bioDraft = this.profileUser?.bio || '';
  }

  cancelEditBio(): void {
    this.editingBio = false;
    this.profileError = '';
    this.usernameDraft = this.profileUser?.username || '';
    this.emailDraft = this.profileUser?.email || '';
    this.fullNameDraft = this.profileUser?.fullName || '';
    this.bioDraft = this.profileUser?.bio || '';
  }

  saveBio(): void {
    if (!this.profileUser) return;
    const trimmedUsername = this.usernameDraft.trim();
    const trimmedEmail = this.emailDraft.trim();
    const trimmedFullName = this.fullNameDraft.trim();

    if (trimmedUsername.length < 3) {
      this.profileError = 'Username must be at least 3 characters.';
      return;
    }

    if (!trimmedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      this.profileError = 'Please enter a valid email address.';
      return;
    }

    if (!trimmedFullName) {
      this.profileError = 'Full name is required.';
      return;
    }

    const payload: UpdateProfileRequest = {
      username: trimmedUsername,
      email: trimmedEmail,
      fullName: trimmedFullName,
      bio: this.bioDraft?.trim() || null,
      profilePicUrl: this.profileUser.profilePicUrl
    };

    this.profileSaveLoading = true;
    this.profileError = '';

    this.authService.updateProfile(payload).subscribe({
      next: (user) => {
        this.profileUser = user;
        this.currentUser = this.authService.getCurrentUser();
        this.usernameDraft = user.username || '';
        this.emailDraft = user.email || '';
        this.fullNameDraft = user.fullName || '';
        this.bioDraft = user.bio || '';
        this.editingBio = false;
        this.profileSaveLoading = false;
      },
      error: (err) => {
        this.profileSaveLoading = false;
        this.profileError = err?.error?.message || 'Could not update profile.';
      }
    });
  }

  onProfilePictureSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) {
      return;
    }

    this.pictureUploadLoading = true;
    this.profileError = '';
    this.selectedProfilePictureName = file.name;

    this.authService.uploadProfilePicture(file).subscribe({
      next: (user) => {
        this.profileUser = user;
        this.currentUser = this.authService.getCurrentUser();
        this.pictureUploadLoading = false;
      },
      error: (err) => {
        if (err?.status === 404) {
          this.authService.uploadProfilePictureWithFallback(file).subscribe({
            next: (user) => {
              this.profileUser = user;
              this.currentUser = this.authService.getCurrentUser();
              this.pictureUploadLoading = false;
            },
            error: (fallbackErr) => {
              this.pictureUploadLoading = false;
              this.profileError = fallbackErr?.error?.message || 'Could not upload profile picture.';
            }
          });
          return;
        }

        this.pictureUploadLoading = false;
        this.profileError = err?.error?.message || 'Could not upload profile picture.';
      }
    });

    input.value = '';
  }

  openConnections(type: 'followers' | 'following'): void {
    this.connectionsModalOpen = true;
    this.connectionsTitle = type === 'followers' ? 'Followers' : 'Following';
    this.connectionsLoading = true;
    this.connections = [];

    const request$ = type === 'followers'
      ? this.followService.getFollowers(this.profileUserId)
      : this.followService.getFollowing(this.profileUserId);

    request$.subscribe({
      next: (connections) => {
        this.connections = connections;
        this.connectionsLoading = false;
      },
      error: () => {
        this.connectionsLoading = false;
      }
    });
  }

  closeConnections(): void {
    this.connectionsModalOpen = false;
  }

  goToConnectionProfile(userId: number): void {
    this.closeConnections();
    this.router.navigate(['/profile', userId]);
  }

  getInitial(name: string | null | undefined): string {
    return name ? name[0].toUpperCase() : '?';
  }

  hasProfilePicture(user: UserInfo | null): boolean {
    return !!user?.profilePicUrl;
  }

  formatTime(iso: string): string {
    return new Date(iso).toLocaleDateString();
  }

  getRichTextSegments(value: string | null | undefined): RichTextSegment[] {
    return parseRichText(value);
  }

  onMentionClick(username: string): void {
    this.authService.searchUsers(username).subscribe({
      next: (page) => {
        const matchedUser = (page.content || []).find((user: UserInfo) => user.username?.toLowerCase() === username.toLowerCase());
        if (matchedUser) {
          this.router.navigate(['/profile', matchedUser.userId]);
        }
      },
      error: () => {}
    });
  }

  onHashtagClick(tag: string): void {
    this.router.navigate(['/search'], {
      queryParams: {
        mode: 'posts',
        q: tag.startsWith('#') ? tag : `#${tag}`
      }
    });
  }

  goToFeed(): void {
    this.router.navigate(['/feed']);
  }

  isLoggedIn(): boolean {
    return !!this.currentUser;
  }

  isAdmin(): boolean {
    return this.authService.isAdmin();
  }

  canManageProfileRole(): boolean {
    return this.authService.canManageRoles() && !this.isOwnProfile && !!this.profileUser;
  }

  makeAdmin(): void {
    if (!this.profileUser) {
      return;
    }
    this.roleActionLoading = true;
    this.authService.updateUserRole(this.profileUser.userId, { role: 'ADMIN' }).subscribe({
      next: (user) => {
        this.profileUser = user;
        this.roleActionLoading = false;
      },
      error: () => {
        this.roleActionLoading = false;
      }
    });
  }

  removeAdmin(): void {
    if (!this.profileUser) {
      return;
    }
    this.roleActionLoading = true;
    this.authService.updateUserRole(this.profileUser.userId, { role: 'USER' }).subscribe({
      next: (user) => {
        this.profileUser = user;
        this.roleActionLoading = false;
      },
      error: () => {
        this.roleActionLoading = false;
      }
    });
  }
}
