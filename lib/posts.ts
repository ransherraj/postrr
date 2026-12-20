import type { Post, User, Like, Bookmark } from "@prisma/client";

type PostWithMeta = Post & {
  author: Pick<User, "id" | "name" | "username" | "image">;
  likes?: Like[];
  bookmarks?: Bookmark[];
  _count?: { likes: number; comments: number; bookmarks?: number };
};

export function popularityScore(post: {
  likeCount: number;
  commentCount: number;
  bookmarkCount?: number;
  views?: number;
}) {
  return (
    post.likeCount * 3 +
    post.commentCount * 4 +
    (post.bookmarkCount ?? 0) * 5 +
    (post.views ?? 0) * 0.2
  );
}

export function formatPostDateTime(value: string | Date) {
  const date = typeof value === "string" ? new Date(value) : value;
  return new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(date);
}

export function formatRelativeTime(value: string | Date) {
  const date = typeof value === "string" ? new Date(value) : value;
  const diffSec = Math.max(0, Math.floor((Date.now() - date.getTime()) / 1000));
  if (diffSec < 60) return "just now";
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 30) return `${diffDay}d ago`;
  return date.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
}

export function estimateReadingTime(text: string) {
  const words = text.trim().split(/\s+/).filter(Boolean).length;
  if (words < 45) return null;
  return `${Math.max(1, Math.ceil(words / 200))} min read`;
}

export function serializePost(post: PostWithMeta, viewerId?: string) {
  const likeCount = post._count?.likes ?? post.likes?.length ?? 0;
  const commentCount = post._count?.comments ?? 0;
  const bookmarkCount = post._count?.bookmarks ?? 0;
  const edited = post.updatedAt.getTime() - post.createdAt.getTime() > 1500;
  return {
    id: post.id,
    kind: post.kind,
    caption: post.caption,
    details: post.details,
    mediaUrl: post.mediaUrl,
    mediaType: post.mediaType,
    mimeType: post.mimeType,
    mediaSize: post.mediaSize,
    fileName: post.fileName,
    views: post.views,
    expiresAt: post.expiresAt,
    createdAt: post.createdAt,
    updatedAt: post.updatedAt,
    edited,
    author: post.author,
    likeCount,
    commentCount,
    bookmarkCount,
    score: popularityScore({ likeCount, commentCount, bookmarkCount, views: post.views }),
    liked: viewerId ? Boolean(post.likes?.some((like) => like.userId === viewerId)) : false,
    bookmarked: viewerId
      ? Boolean(post.bookmarks?.some((item) => item.userId === viewerId))
      : false,
    sharePath: `/p/${post.id}`,
  };
}

export const postInclude = (viewerId?: string) => ({
  author: { select: { id: true, name: true, username: true, image: true } },
  likes: viewerId ? { where: { userId: viewerId } } : false,
  bookmarks: viewerId ? { where: { userId: viewerId } } : false,
  _count: {
    select: {
      likes: true,
      bookmarks: true,
      comments: { where: { deletedAt: null } },
    },
  },
});
