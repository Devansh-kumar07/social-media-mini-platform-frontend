import { AfterViewInit, Component, ElementRef, OnDestroy, OnInit, QueryList, ViewChildren } from '@angular/core';
import { PostService, Post, Comment, ReactionResponse } from '../../services/post.service';
import { AuthService, UserInfo } from '../../services/auth.service';
import { FollowService } from '../../services/follow.service';
import { Router } from '@angular/router';
import { MediaItem, MediaService } from '../../services/media.service';
import { HashtagResult, SearchApiService } from '../../services/search-api.service';
import { RichTextSegment, parseRichText } from '../../utils/rich-text.util';
import { Subscription } from 'rxjs';

interface PostUI extends Post {
  authorName?: string;
  authorProfilePicUrl?: string | null;
  mediaTypes?: Array<'image' | 'video'>;
  currentMediaIndex?: number;
  showComments?: boolean;
  comments?: Comment[];
  newComment?: string;
  likedByMe?: boolean;
  loadingComment?: boolean;
}

interface CommentUI extends Comment {
  authorName?: string;
  authorProfilePicUrl?: string | null;
  replies: CommentUI[];
}

interface StoryUI {
  storyId: number;
  authorId: number;
  authorName: string;
  authorProfilePicUrl?: string | null;
  mediaUrl: string;
  mediaType: 'image' | 'video';
  caption?: string;
  viewsCount: number;
  createdAt: string;
  expiresAt: string;
}

@Component({
  selector: 'app-feed',
  templateUrl: './feed.component.html'
})
export class FeedComponent implements OnInit, AfterViewInit, OnDestroy {
  private readonly viewedStoriesKey = 'connectsphere_viewed_story_keys';
  private likedPostIds = new Set<number>();
  private feedVideoObserver: IntersectionObserver | null = null;
  private visibleFeedVideoRatios = new Map<number, number>();
  private feedVideoChangesSub?: Subscription;

  @ViewChildren('feedVideo') feedVideoElements!: QueryList<ElementRef<HTMLVideoElement>>;

  posts: PostUI[] = [];
  stories: StoryUI[] = [];
  currentUser: UserInfo | null = null;
  private userNameCache: Record<number, string> = {};
  private userProfilePicCache: Record<number, string | null> = {};

  newPostContent: string = '';
  creatingPost: boolean = false;
  loadingFeed: boolean = false;
  uploadingStory: boolean = false;
  savingEdit: boolean = false;

  selectedMediaPreviews: { url: string; type: 'image' | 'video' }[] = [];
  selectedMediaFiles: File[] = [];
  selectedMediaIndex: number = 0;
  selectedStoryPreview: { url: string; type: 'image' | 'video' } | null = null;
  selectedStoryFile: File | null = null;
  storyCaption: string = '';
  activeStory: StoryUI | null = null;
  editingPostId: number | null = null;
  editPostContent: string = '';

  currentPage: number = 0;
  hasMore: boolean = true;
  feedMode: 'public' | 'personal' = 'public';

  suggestedUsers: UserInfo[] = [];
  trendingHashtags: HashtagResult[] = [];
  activeFeedVideoPostId: number | null = null;

  constructor(
    private postService: PostService,
    private authService: AuthService,
    private followService: FollowService,
    private mediaService: MediaService,
    private searchApiService: SearchApiService,
    private router: Router
  ) {}

  ngOnInit(): void {
    this.currentUser = this.authService.getCurrentUser();
    this.loadStories();
    if (this.canInteract()) {
      this.loadMyReactions();
    }
    this.loadFeed(true);
    if (this.canInteract()) {
      this.loadSuggestions();
    }
    this.loadTrendingHashtags();
  }

  ngAfterViewInit(): void {
    this.observeFeedVideos();
    this.feedVideoChangesSub = this.feedVideoElements.changes.subscribe(() => {
      this.observeFeedVideos();
    });
  }

  ngOnDestroy(): void {
    this.feedVideoChangesSub?.unsubscribe();
    this.disconnectFeedVideoObserver();
    this.pauseAllFeedVideos();
  }

  loadFeed(reset: boolean = false): void {
    if (reset) {
      this.currentPage = 0;
      this.posts = [];
      this.hasMore = true;
    }

    if (!this.hasMore) return;
    this.loadingFeed = true;

    const userId = this.authService.getUserId();
    if (this.feedMode === 'personal' && !userId) {
      this.loadingFeed = false;
      this.posts = [];
      this.hasMore = false;
      return;
    }

    const obs = this.feedMode === 'personal'
      ? this.postService.getPersonalizedFeed(userId!, this.currentPage)
      : this.postService.getPublicFeed(this.currentPage);

    obs.subscribe({
      next: (page) => {
        this.loadingFeed = false;
        const newPosts: PostUI[] = page.content.map(p => ({
          ...p,
          authorProfilePicUrl: null,
          currentMediaIndex: 0,
          showComments: false,
          comments: [],
          newComment: '',
          likedByMe: this.likedPostIds.has(p.postId)
        }));
        this.posts = this.sortPostsByLatest([...this.posts, ...newPosts]);
        this.hasMore = !page.last;
        this.currentPage++;
        this.loadAuthorNames(newPosts);
        this.loadPostMediaTypes(newPosts);
        this.syncReactionState(newPosts);
      },
      error: () => { this.loadingFeed = false; }
    });
  }

  switchFeed(mode: 'public' | 'personal'): void {
    if (mode === 'personal' && !this.canInteract()) {
      this.promptLogin('open the following feed');
      return;
    }
    this.feedMode = mode;
    this.loadFeed(true);
  }

  loadAuthorNames(posts: PostUI[]): void {
    const uniqueIds = [...new Set(posts.map(p => p.authorId))];
    uniqueIds.forEach(id => {
      this.authService.getUserById(id).subscribe({
        next: (user) => {
          this.posts.forEach(p => {
            if (p.authorId === id) {
              p.authorName = user.fullName || user.username;
              p.authorProfilePicUrl = user.profilePicUrl;
            }
          });
        },
        error: () => {}
      });
    });
  }

  createPost(): void {
    if (!this.canInteract()) {
      this.promptLogin('create a post');
      return;
    }
    if (!this.canSubmitPost()) return;
    this.creatingPost = true;
    const request$ = this.selectedMediaFiles.length > 0
      ? this.postService.createPostWithMedia(this.newPostContent, this.selectedMediaFiles)
      : this.postService.createPost(this.newPostContent.trim());

    request$.subscribe({
      next: (createdPost) => {
        const post: PostUI = {
          ...createdPost,
          authorName: this.currentUser?.fullName || this.currentUser?.username || 'You',
          authorProfilePicUrl: this.currentUser?.profilePicUrl || null,
          mediaTypes: this.selectedMediaFiles.map(file => file.type.startsWith('video/') ? 'video' : 'image'),
          currentMediaIndex: 0,
          showComments: false,
          comments: [],
          newComment: '',
          likedByMe: false
        };
        this.posts = this.sortPostsByLatest([post, ...this.posts.filter(existing => existing.postId !== post.postId)]);
        this.newPostContent = '';
        this.clearSelectedMedia();
        this.creatingPost = false;
      },
      error: () => {
        this.creatingPost = false;
        alert('Could not create post.');
      }
    });
  }

  toggleLike(post: PostUI): void {
    if (!this.canInteract()) {
      this.promptLogin('like posts');
      return;
    }
    if (post.likedByMe) {
      this.postService.unlikePost(post.postId).subscribe({
        next: () => {
          post.likedByMe = false;
          this.likedPostIds.delete(post.postId);
          this.refreshPostReactionSummary(post);
        },
        error: () => {
          this.refreshPostReactionSummary(post);
        }
      });
    } else {
      this.postService.likePost(post.postId).subscribe({
        next: () => {
          post.likedByMe = true;
          this.likedPostIds.add(post.postId);
          this.refreshPostReactionSummary(post);
        },
        error: (err) => {
          if (err.status === 400) {
            post.likedByMe = true;
            this.likedPostIds.add(post.postId);
          }
          this.refreshPostReactionSummary(post);
        }
      });
    }
  }

  toggleComments(post: PostUI): void {
    post.showComments = !post.showComments;

    if (post.showComments && post.comments!.length === 0) {
      this.postService.getComments(post.postId).subscribe({
        next: (comments) => {
          post.comments = this.withCommentAuthors(comments);
          this.loadCommentAuthorNames(post.comments as CommentUI[]);
        },
        error: () => {}
      });
    }
  }

  submitComment(post: PostUI): void {
    if (!this.canInteract()) {
      this.promptLogin('comment');
      return;
    }
    if (!post.newComment?.trim()) return;

    post.loadingComment = true;
    this.postService.addComment(post.postId, post.newComment.trim()).subscribe({
      next: (comment) => {
        const enrichedComment: CommentUI = {
          ...comment,
          authorName: this.currentUser?.fullName || this.currentUser?.username || `User #${comment.authorId}`,
          authorProfilePicUrl: this.currentUser?.profilePicUrl || null,
          replies: this.withCommentAuthors(comment.replies || [])
        };
        post.comments = [enrichedComment, ...((post.comments || []) as CommentUI[])];
        post.commentsCount++;
        post.newComment = '';
        post.loadingComment = false;
      },
      error: () => { post.loadingComment = false; }
    });
  }

  deletePost(post: PostUI): void {
    if (!confirm('Delete this post?')) return;

    this.postService.deletePost(post.postId).subscribe({
      next: () => {
        this.posts = this.sortPostsByLatest(this.posts.filter(p => p.postId !== post.postId));
      },
      error: () => alert('Could not delete post.')
    });
  }

  startEditPost(post: PostUI): void {
    this.editingPostId = post.postId;
    this.editPostContent = post.content || '';
  }

  cancelEditPost(): void {
    this.editingPostId = null;
    this.editPostContent = '';
    this.savingEdit = false;
  }

  saveEditPost(post: PostUI): void {
    const trimmedContent = this.editPostContent.trim();
    if (!trimmedContent && (!post.mediaUrls || post.mediaUrls.length === 0)) {
      return;
    }

    this.savingEdit = true;
    this.postService.updatePost(post.postId, trimmedContent).subscribe({
      next: (updatedPost) => {
        post.content = updatedPost.content;
        post.updatedAt = updatedPost.updatedAt;
        this.posts = this.sortPostsByLatest([...this.posts]);
        this.cancelEditPost();
      },
      error: () => {
        this.savingEdit = false;
      }
    });
  }

  goToProfile(userId: number): void {
    this.router.navigate(['/profile', userId]);
  }

  getInitial(name: string | undefined): string {
    return name ? name[0].toUpperCase() : '?';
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

  isMyPost(post: PostUI): boolean {
    return post.authorId === this.authService.getUserId();
  }

  canAdminModeratePost(post: PostUI): boolean {
    return this.authService.canManageRoles();
  }

  canAdminModerateComment(comment: CommentUI): boolean {
    return this.authService.canManageRoles();
  }

  getAuthorInitial(post: PostUI): string {
    return this.getInitial(post.authorName);
  }

  hasImageAvatar(url: string | null | undefined): boolean {
    return !!url;
  }

  getCommentAuthorName(comment: CommentUI): string {
    return comment.authorName || `User #${comment.authorId}`;
  }

  getCommentAuthorProfilePic(comment: CommentUI): string | null {
    return comment.authorProfilePicUrl || null;
  }

  getRichTextSegments(value: string | null | undefined): RichTextSegment[] {
    return parseRichText(value);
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
    this.router.navigate(['/search'], {
      queryParams: {
        mode: 'posts',
        q: tag.startsWith('#') ? tag : `#${tag}`
      }
    });
  }

  loadSuggestions(): void {
    const userId = this.authService.getUserId();
    if (!userId) return;
    this.followService.getSuggestions(userId).subscribe({
      next: (ids) => {
        ids.slice(0, 3).forEach(id => {
          this.authService.getUserById(id).subscribe({
            next: (u) => this.suggestedUsers.push(u),
            error: () => {}
          });
        });
      },
      error: () => {}
    });
  }

  followSuggestion(userId: number): void {
    if (!this.canInteract()) {
      this.promptLogin('follow users');
      return;
    }
    this.followService.follow(userId).subscribe({
      next: () => {
        this.suggestedUsers = this.suggestedUsers.filter(u => u.userId !== userId);
      },
      error: () => {}
    });
  }

  onMediaSelected(event: Event): void {
    if (!this.canInteract()) {
      this.promptLogin('add media');
      return;
    }
    const input = event.target as HTMLInputElement;
    const files = Array.from(input.files || []);

    files.forEach(file => {
      this.selectedMediaFiles.push(file);
      const reader = new FileReader();
      reader.onload = () => {
        this.selectedMediaPreviews.push({
          url: String(reader.result),
          type: file.type.startsWith('video/') ? 'video' : 'image'
        });
      };
      reader.readAsDataURL(file);
    });

    input.value = '';
  }

  removeSelectedMedia(index: number): void {
    this.selectedMediaPreviews.splice(index, 1);
    this.selectedMediaFiles.splice(index, 1);
    this.selectedMediaIndex = Math.max(0, Math.min(this.selectedMediaIndex, this.selectedMediaPreviews.length - 1));
  }

  clearSelectedMedia(): void {
    this.selectedMediaPreviews = [];
    this.selectedMediaFiles = [];
    this.selectedMediaIndex = 0;
  }

  onStorySelected(event: Event): void {
    if (!this.canInteract()) {
      this.promptLogin('add a story');
      return;
    }
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) {
      return;
    }
    this.selectedStoryFile = file;

    const reader = new FileReader();
    reader.onload = () => {
      this.selectedStoryPreview = {
        url: String(reader.result),
        type: file.type.startsWith('video/') ? 'video' : 'image'
      };
    };
    reader.readAsDataURL(file);
    input.value = '';
  }

  addStory(): void {
    if (!this.canInteract()) {
      this.promptLogin('add a story');
      return;
    }
    if (!this.selectedStoryPreview || !this.selectedStoryFile || !this.currentUser) {
      return;
    }

    this.uploadingStory = true;
    this.mediaService.uploadStory(this.currentUser.userId, this.selectedStoryFile, this.storyCaption.trim()).subscribe({
      next: () => {
        this.selectedStoryPreview = null;
        this.selectedStoryFile = null;
        this.storyCaption = '';
        this.uploadingStory = false;
        this.loadStories();
      },
      error: () => {
        this.uploadingStory = false;
        alert('Could not upload story.');
      }
    });
  }

  openStory(story: StoryUI): void {
    this.activeStory = story;

    const currentUserId = this.authService.getUserId();
    if (!currentUserId || currentUserId === story.authorId || this.hasViewedStory(story.storyId, currentUserId)) {
      return;
    }

    this.mediaService.viewStory(story.storyId).subscribe({
      next: (updatedStory) => {
        this.markStoryViewed(story.storyId, currentUserId);
        this.updateStoryViews(updatedStory.mediaId, updatedStory.viewsCount);
      },
      error: () => {}
    });
  }

  closeStory(): void {
    this.activeStory = null;
  }

  deleteStory(story: StoryUI, event?: Event): void {
    event?.stopPropagation();

    const currentUserId = this.authService.getUserId();
    if (!currentUserId || currentUserId !== story.authorId) {
      return;
    }
    if (!confirm('Delete this story?')) {
      return;
    }

    this.mediaService.deleteStory(story.storyId, currentUserId).subscribe({
      next: () => {
        this.stories = this.stories.filter(item => item.storyId !== story.storyId);
        if (this.activeStory?.storyId === story.storyId) {
          this.activeStory = null;
        }
      },
      error: () => {
        alert('Could not delete story.');
      }
    });
  }

  getMediaType(url: string): 'image' | 'video' {
    if (url.startsWith('data:video/')) {
      return 'video';
    }
    if (url.startsWith('data:image/')) {
      return 'image';
    }

    const lowerUrl = url.toLowerCase();
    if (lowerUrl.endsWith('.mp4') || lowerUrl.endsWith('.webm') || lowerUrl.endsWith('.ogg')) {
      return 'video';
    }
    return 'image';
  }

  canSubmitPost(): boolean {
    return !!this.newPostContent.trim() || this.selectedMediaPreviews.length > 0;
  }

  isLoggedIn(): boolean {
    return !!this.currentUser;
  }

  canInteract(): boolean {
    return this.authService.canInteract();
  }

  promptLogin(action: string): void {
    alert(`Please login to ${action}.`);
    this.router.navigate(['/login']);
  }

  hasMultipleSelectedMedia(): boolean {
    return this.selectedMediaPreviews.length > 1;
  }

  previousSelectedMedia(): void {
    if (!this.selectedMediaPreviews.length) {
      return;
    }
    this.selectedMediaIndex = (this.selectedMediaIndex - 1 + this.selectedMediaPreviews.length) % this.selectedMediaPreviews.length;
  }

  nextSelectedMedia(): void {
    if (!this.selectedMediaPreviews.length) {
      return;
    }
    this.selectedMediaIndex = (this.selectedMediaIndex + 1) % this.selectedMediaPreviews.length;
  }

  setSelectedMediaIndex(index: number): void {
    this.selectedMediaIndex = index;
  }

  hasMultiplePostMedia(post: PostUI): boolean {
    return (post.mediaUrls?.length || 0) > 1;
  }

  getActivePostMedia(post: PostUI): string | null {
    if (!post.mediaUrls?.length) {
      return null;
    }
    const currentIndex = post.currentMediaIndex || 0;
    return post.mediaUrls[currentIndex] || post.mediaUrls[0];
  }

  getActivePostMediaType(post: PostUI): 'image' | 'video' {
    const currentIndex = post.currentMediaIndex || 0;
    return post.mediaTypes?.[currentIndex] || this.getMediaType(this.getActivePostMedia(post) || '');
  }

  previousPostMedia(post: PostUI): void {
    if (!post.mediaUrls?.length) {
      return;
    }
    const currentIndex = post.currentMediaIndex || 0;
    post.currentMediaIndex = (currentIndex - 1 + post.mediaUrls.length) % post.mediaUrls.length;
  }

  nextPostMedia(post: PostUI): void {
    if (!post.mediaUrls?.length) {
      return;
    }
    const currentIndex = post.currentMediaIndex || 0;
    post.currentMediaIndex = (currentIndex + 1) % post.mediaUrls.length;
  }

  setPostMediaIndex(post: PostUI, index: number): void {
    post.currentMediaIndex = index;
  }

  onFeedVideoPlay(postId: number): void {
    const activeVideo = this.findFeedVideoByPostId(postId);
    if (!activeVideo) {
      return;
    }

    this.visibleFeedVideoRatios.set(postId, Math.max(this.visibleFeedVideoRatios.get(postId) || 0, 1));
    this.activateFeedVideo(activeVideo);
  }

  private withCommentAuthors(comments: Comment[]): CommentUI[] {
    return comments.map(comment => ({
      ...comment,
      authorName: this.userNameCache[comment.authorId],
      authorProfilePicUrl: this.userProfilePicCache[comment.authorId] ?? null,
      replies: this.withCommentAuthors(comment.replies || [])
    }));
  }

  private loadCommentAuthorNames(comments: CommentUI[]): void {
    const allComments = this.flattenComments(comments);
    const missingIds = [...new Set(
      allComments
        .map(comment => comment.authorId)
        .filter(authorId => !this.userNameCache[authorId])
    )];

    missingIds.forEach(authorId => {
      this.authService.getUserById(authorId).subscribe({
        next: (user) => {
          this.userNameCache[authorId] = user.fullName || user.username;
          this.userProfilePicCache[authorId] = user.profilePicUrl || null;
          this.posts = this.posts.map(post => ({
            ...post,
            comments: this.refreshCommentNames((post.comments || []) as CommentUI[])
          }));
        },
        error: () => {}
      });
    });
  }

  private refreshCommentNames(comments: CommentUI[]): CommentUI[] {
    return comments.map(comment => ({
      ...comment,
      authorName: this.userNameCache[comment.authorId] || comment.authorName,
      authorProfilePicUrl: this.userProfilePicCache[comment.authorId] ?? comment.authorProfilePicUrl ?? null,
      replies: this.refreshCommentNames(comment.replies || [])
    }));
  }

  adminDeletePost(post: PostUI): void {
    if (!this.canAdminModeratePost(post) || !confirm('Admin remove this post?')) {
      return;
    }

    this.postService.adminDeletePost(post.postId).subscribe({
      next: () => {
        this.posts = this.sortPostsByLatest(this.posts.filter(item => item.postId !== post.postId));
      },
      error: () => alert('Could not remove post as admin.')
    });
  }

  adminDeleteComment(post: PostUI, comment: CommentUI): void {
    if (!this.canAdminModerateComment(comment) || !confirm('Admin remove this comment?')) {
      return;
    }

    this.postService.adminDeleteComment(comment.commentId).subscribe({
      next: () => {
        post.comments = (post.comments || []).filter(item => item.commentId !== comment.commentId);
        post.commentsCount = Math.max(0, post.commentsCount - 1);
      },
      error: () => alert('Could not remove comment as admin.')
    });
  }

  private flattenComments(comments: CommentUI[]): CommentUI[] {
    return comments.flatMap(comment => [comment, ...this.flattenComments(comment.replies || [])]);
  }

  private loadMyReactions(): void {
    this.postService.getMyReactions().subscribe({
      next: (reactions) => {
        this.likedPostIds = new Set(
          reactions
            .filter((reaction: ReactionResponse) => reaction.targetType === 'POST' && reaction.reactionType === 'LIKE')
            .map((reaction: ReactionResponse) => reaction.targetId)
        );
        this.posts = this.posts.map(post => ({
          ...post,
          likedByMe: this.likedPostIds.has(post.postId)
        }));
      },
      error: () => {}
    });
  }

  private syncReactionState(posts: PostUI[]): void {
    posts.forEach(post => {
      post.likedByMe = this.likedPostIds.has(post.postId);
      this.refreshPostReactionSummary(post);
    });
  }

  private refreshPostReactionSummary(post: PostUI): void {
    this.postService.getReactionSummary(post.postId).subscribe({
      next: (summary) => {
        post.likesCount = summary.totalCount;
      },
      error: () => {}
    });
  }

  private loadStories(): void {
    this.mediaService.getActiveStories().subscribe({
      next: (stories) => {
        this.stories = stories
          .sort((left, right) => new Date(right.createdAt).getTime() - new Date(left.createdAt).getTime())
          .map(story => this.mapStory(story));

        const uniqueAuthorIds = [...new Set(this.stories.map(story => story.authorId))];
        uniqueAuthorIds.forEach(authorId => {
          this.authService.getUserById(authorId).subscribe({
            next: (user) => {
              this.stories = this.stories.map(story => story.authorId === authorId
                ? {
                    ...story,
                    authorName: user.fullName || user.username,
                    authorProfilePicUrl: user.profilePicUrl
                  }
                : story);

              if (this.activeStory?.authorId === authorId) {
                this.activeStory = {
                  ...this.activeStory,
                  authorName: user.fullName || user.username,
                  authorProfilePicUrl: user.profilePicUrl
                };
              }
            },
            error: () => {}
          });
        });
      },
      error: () => {
        this.stories = [];
      }
    });
  }

  private hasViewedStory(storyId: number, userId: number): boolean {
    return this.readViewedStoryKeys().includes(this.getViewedStoryKey(storyId, userId));
  }

  private markStoryViewed(storyId: number, userId: number): void {
    const viewedKeys = this.readViewedStoryKeys();
    const storyKey = this.getViewedStoryKey(storyId, userId);
    if (!viewedKeys.includes(storyKey)) {
      viewedKeys.push(storyKey);
      localStorage.setItem(this.viewedStoriesKey, JSON.stringify(viewedKeys));
    }
  }

  private readViewedStoryKeys(): string[] {
    const raw = localStorage.getItem(this.viewedStoriesKey);
    return raw ? JSON.parse(raw) : [];
  }

  private getViewedStoryKey(storyId: number, userId: number): string {
    return `${userId}:${storyId}`;
  }

  private updateStoryViews(storyId: number, viewsCount: number): void {
    this.stories = this.stories.map(story => story.storyId === storyId
      ? { ...story, viewsCount }
      : story
    );

    if (this.activeStory?.storyId === storyId) {
      this.activeStory = {
        ...this.activeStory,
        viewsCount
      };
    }
  }

  private mapStory(story: MediaItem): StoryUI {
    return {
      storyId: story.mediaId,
      authorId: story.ownerId,
      authorName: `User #${story.ownerId}`,
      authorProfilePicUrl: null,
      mediaUrl: story.downloadUrl,
      mediaType: story.contentType.startsWith('video/') ? 'video' : 'image',
      caption: story.caption,
      viewsCount: story.viewsCount,
      createdAt: story.createdAt,
      expiresAt: story.expiresAt || story.createdAt
    };
  }

  private sortPostsByLatest(posts: PostUI[]): PostUI[] {
    return [...posts].sort((left, right) => {
      const rightTime = new Date(right.createdAt || right.updatedAt).getTime();
      const leftTime = new Date(left.createdAt || left.updatedAt).getTime();
      return rightTime - leftTime;
    });
  }

  private loadTrendingHashtags(): void {
    this.searchApiService.getTrendingHashtags(5).subscribe({
      next: (hashtags) => {
        this.trendingHashtags = hashtags;
      },
      error: () => {
        this.trendingHashtags = [];
      }
    });
  }

  private loadPostMediaTypes(posts: PostUI[]): void {
    posts
      .filter(post => (post.mediaUrls?.length || 0) > 0)
      .forEach(post => {
        this.mediaService.getMediaByPost(post.postId).subscribe({
          next: (mediaItems) => {
            const mediaTypes = mediaItems.map(item => item.contentType.startsWith('video/') ? 'video' : 'image');
            this.posts = this.posts.map(existing => existing.postId === post.postId
              ? { ...existing, mediaTypes }
              : existing
            );
          },
          error: () => {}
        });
      });
  }

  private observeFeedVideos(): void {
    if (typeof IntersectionObserver === 'undefined' || !this.feedVideoElements) {
      return;
    }

    this.disconnectFeedVideoObserver();

    const videos = this.getFeedVideos();
    if (!videos.length) {
      this.activeFeedVideoPostId = null;
      this.visibleFeedVideoRatios.clear();
      return;
    }

    this.feedVideoObserver = new IntersectionObserver(
      entries => {
        entries.forEach(entry => {
          const video = entry.target as HTMLVideoElement;
          const postId = Number(video.dataset['postId']);
          if (!postId) {
            return;
          }

          if (entry.isIntersecting) {
            this.visibleFeedVideoRatios.set(postId, entry.intersectionRatio);
          } else {
            this.visibleFeedVideoRatios.delete(postId);
            this.pauseVideo(video);
          }
        });

        this.syncActiveFeedVideo();
      },
      {
        threshold: [0, 0.25, 0.5, 0.75, 1]
      }
    );

    videos.forEach(video => {
      video.playsInline = true;
      video.preload = 'metadata';
      this.feedVideoObserver?.observe(video);
    });

    this.syncActiveFeedVideo();
  }

  private syncActiveFeedVideo(): void {
    const videos = this.getFeedVideos();
    if (!videos.length) {
      this.activeFeedVideoPostId = null;
      this.visibleFeedVideoRatios.clear();
      return;
    }

    let nextActiveVideo: HTMLVideoElement | null = null;
    let maxRatio = 0;

    videos.forEach(video => {
      const postId = Number(video.dataset['postId']);
      const ratio = this.visibleFeedVideoRatios.get(postId) || 0;
      if (ratio > maxRatio) {
        maxRatio = ratio;
        nextActiveVideo = video;
      }
    });

    if (!nextActiveVideo || maxRatio < 0.6) {
      this.activeFeedVideoPostId = null;
      videos.forEach(video => {
        video.muted = true;
        this.pauseVideo(video);
      });
      return;
    }

    this.activateFeedVideo(nextActiveVideo);
  }

  private activateFeedVideo(activeVideo: HTMLVideoElement): void {
    const activePostId = Number(activeVideo.dataset['postId']);
    this.activeFeedVideoPostId = Number.isFinite(activePostId) ? activePostId : null;

    this.getFeedVideos().forEach(video => {
      const isActive = video === activeVideo;
      video.muted = !isActive;
      if (!isActive) {
        this.pauseVideo(video);
      }
    });

    if (activeVideo.paused) {
      activeVideo.play().catch(() => {
        // Browser autoplay policy can block unmuted autoplay until user interaction.
      });
    }
  }

  private pauseAllFeedVideos(): void {
    this.getFeedVideos().forEach(video => this.pauseVideo(video));
  }

  private pauseVideo(video: HTMLVideoElement): void {
    if (!video.paused) {
      video.pause();
    }
  }

  private disconnectFeedVideoObserver(): void {
    this.feedVideoObserver?.disconnect();
    this.feedVideoObserver = null;
  }

  private getFeedVideos(): HTMLVideoElement[] {
    return this.feedVideoElements?.toArray().map(videoRef => videoRef.nativeElement) || [];
  }

  private findFeedVideoByPostId(postId: number): HTMLVideoElement | undefined {
    return this.getFeedVideos().find(video => Number(video.dataset['postId']) === postId);
  }
}
