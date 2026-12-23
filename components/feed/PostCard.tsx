"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import {
  AlertTriangle,
  Bookmark,
  Briefcase,
  Clock,
  Download,
  ExternalLink,
  Eye,
  FileText,
  Film,
  Heart,
  MapPin,
  MessageCircle,
  Share2,
  Sparkles,
} from "lucide-react";
import { Lightbox } from "@/components/feed/Lightbox";
import { formatBytes } from "@/lib/media";
import { estimateReadingTime, formatPostDateTime, formatRelativeTime } from "@/lib/posts";

export type PostDetails = {
  location?: string;
  tags?: string[];
  link?: string;
  mood?: string;
  category?: string;
  contentWarning?: string;
  allowComments?: boolean;
  company?: string;
  jobLocation?: string;
  jobType?: string;
  salary?: string;
  applyUrl?: string;
};

export type PostCardData = {
  id: string;
  kind?: "POST" | "PHOTO" | "REEL" | "STORY" | "JOB" | "FILE";
  caption: string;
  details?: PostDetails | null;
  mediaUrl?: string | null;
  mediaType: "NONE" | "IMAGE" | "VIDEO" | "DOCUMENT";
  mimeType?: string | null;
  mediaSize?: number | null;
  fileName?: string | null;
  views?: number;
  expiresAt?: string | null;
  createdAt: string;
  updatedAt?: string;
  edited?: boolean;
  author: { id: string; name: string | null; username: string | null; image: string | null };
  likeCount: number;
  commentCount: number;
  bookmarkCount?: number;
  liked: boolean;
  bookmarked: boolean;
  sharePath: string;
};

const KIND_META: Record<
  NonNullable<PostCardData["kind"]>,
  { label: string; className: string }
> = {
  POST: { label: "Post", className: "bg-white/5 text-[var(--muted)]" },
  PHOTO: { label: "Photo", className: "bg-sky-500/15 text-sky-300" },
  REEL: { label: "Reel", className: "bg-pink-500/15 text-pink-300" },
  STORY: { label: "Story", className: "bg-amber-500/15 text-amber-300" },
  JOB: { label: "Job", className: "bg-emerald-500/15 text-emerald-300" },
  FILE: { label: "File", className: "bg-violet-500/15 text-violet-300" },
};

export function PostCard({
  post,
  onChange,
  compact = false,
}: {
  post: PostCardData;
  onChange?: (next: Partial<PostCardData>) => void;
  compact?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [comment, setComment] = useState("");
  const [copied, setCopied] = useState(false);
  const [commentError, setCommentError] = useState("");
  const [shareOpen, setShareOpen] = useState(false);
  const router = useRouter();
  const details = (post.details ?? {}) as PostDetails;
  const [revealed, setRevealed] = useState(!details.contentWarning);

  const kind = post.kind ?? "POST";
  const badge = KIND_META[kind];
  const readingTime = estimateReadingTime(post.caption);
  const exactTime = formatPostDateTime(post.createdAt);
  const relativeTime = formatRelativeTime(post.createdAt);
  const extLabel = post.fileName?.includes(".")
    ? post.fileName.split(".").pop()?.toUpperCase()
    : "FILE";

  async function toggle(path: "like" | "bookmark") {
    const res = await fetch(`/api/posts/${post.id}/${path}`, { method: "POST" });
    if (!res.ok) return;
    const data = await res.json();
    if (path === "like") {
      onChange?.({
        liked: data.liked,
        likeCount: post.likeCount + (data.liked ? 1 : -1),
      });
    } else {
      onChange?.({ bookmarked: data.bookmarked });
    }
  }

  async function share() {
    // Keep the Postrr share choices in the app. The OS share sheet can hide
    // the in-app chat action on mobile browsers.
    setShareOpen(true);
  }

  async function copyShareLink() {
    const url = `${window.location.origin}${post.sharePath}`;
    await navigator.clipboard.writeText(url);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
    setShareOpen(false);
  }

  async function sendComment(e: React.FormEvent) {
    e.preventDefault();
    if (!comment.trim()) return;
    setCommentError("");
    const res = await fetch(`/api/posts/${post.id}/comments`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ body: comment }),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      setCommentError(err.error || "Could not post comment");
      return;
    }
    setComment("");
    onChange?.({ commentCount: post.commentCount + 1 });
  }

  return (
    <article className="card card-hover overflow-hidden">
      <div className="flex items-start gap-3 p-4">
        <Link href={`/u/${post.author.username}`} className="shrink-0">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={
              post.author.image ||
              `https://api.dicebear.com/9.x/initials/svg?seed=${post.author.username}`
            }
            alt=""
            className="w-11 h-11 rounded-full object-cover ring-2 ring-[var(--line)]"
          />
        </Link>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 flex-wrap">
            <Link
              href={`/u/${post.author.username}`}
              className="font-semibold text-sm hover:text-[var(--accent)] transition"
            >
              {post.author.name || post.author.username}
            </Link>
            <Link href={`/u/${post.author.username}`} className="text-xs text-[var(--muted)] hover:text-[var(--accent-2)] hover:underline">@{post.author.username}</Link>
            {kind !== "POST" && (
              <span className={`text-[10px] font-semibold px-2 py-0.5 rounded-full ${badge.className}`}>
                {kind === "REEL" && <Film className="inline w-3 h-3 mr-0.5 -mt-0.5" />}
                {kind === "JOB" && <Briefcase className="inline w-3 h-3 mr-0.5 -mt-0.5" />}
                {badge.label}
              </span>
            )}
            {details.mood && (
              <span className="text-[10px] px-2 py-0.5 rounded-full bg-[var(--bg-input)] text-[var(--muted)]">
                <Sparkles className="inline w-3 h-3 mr-0.5 -mt-0.5 text-[var(--accent-2)]" />
                {details.mood}
              </span>
            )}
          </div>
          <div className="flex items-center gap-2 text-[11px] text-[var(--muted)] mt-0.5 flex-wrap">
            <Link href={`/p/${post.id}`} className="hover:underline flex items-center gap-1" title={exactTime}>
              <Clock className="w-3 h-3" />
              <span>{relativeTime}</span>
              <span className="opacity-60">·</span>
              <span>{exactTime}</span>
            </Link>
            {post.edited && <span className="italic opacity-80">(edited)</span>}
            {details.location && (
              <span className="flex items-center gap-0.5">
                · <MapPin className="w-3 h-3" /> {details.location}
              </span>
            )}
            {readingTime && <span>· {readingTime}</span>}
          </div>
        </div>
      </div>

      {!revealed && details.contentWarning ? (
        <div className="mx-4 mb-4 p-5 rounded-2xl border border-amber-500/30 bg-amber-500/10 text-center space-y-2">
          <AlertTriangle className="w-5 h-5 text-amber-400 mx-auto" />
          <p className="text-sm font-medium">Content warning: {details.contentWarning}</p>
          <button
            type="button"
            onClick={() => setRevealed(true)}
            className="text-xs font-semibold px-3 py-1.5 rounded-full bg-amber-500/20 hover:bg-amber-500/30 transition"
          >
            Show post
          </button>
        </div>
      ) : (
        <>
          {kind === "JOB" && (details.company || details.salary || details.jobType) && (
            <div className="mx-4 mb-3 p-4 rounded-2xl border border-emerald-500/25 bg-emerald-500/8 space-y-2">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-2">
                  <Briefcase className="w-4 h-4 text-emerald-400" />
                  <span className="font-semibold text-sm">{details.company || "Hiring"}</span>
                </div>
                {details.jobType && (
                  <span className="text-[11px] font-medium px-2.5 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300">
                    {details.jobType}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-3 text-xs text-[var(--muted)] flex-wrap">
                {details.jobLocation && (
                  <span className="flex items-center gap-1">
                    <MapPin className="w-3.5 h-3.5" /> {details.jobLocation}
                  </span>
                )}
                {details.salary && (
                  <span className="font-semibold text-[var(--ink)]">{details.salary}</span>
                )}
              </div>
              {details.applyUrl && (
                <a
                  href={details.applyUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 text-xs font-semibold accent-btn px-3.5 py-1.5 rounded-xl mt-1"
                >
                  Apply now <ExternalLink className="w-3.5 h-3.5" />
                </a>
              )}
            </div>
          )}

          {post.mediaUrl && post.mediaType === "VIDEO" && (
            <button
              type="button"
              className={`block w-full bg-black relative group ${
                kind === "REEL" ? "aspect-[9/14] max-h-[560px] mx-auto" : ""
              }`}
              onClick={() => setOpen(true)}
            >
              <video
                src={post.mediaUrl}
                muted
                playsInline
                loop
                preload="none"
                controls={false}
                className={`w-full h-full ${kind === "REEL" ? "object-cover" : "max-h-[520px] object-cover"}`}
              />
              <span className="absolute bottom-3 right-3 text-[11px] font-semibold bg-black/70 text-white px-2.5 py-1 rounded-full">
                {kind === "REEL" ? "Reel · Tap to watch" : "Tap to expand"}
              </span>
            </button>
          )}

          {post.mediaUrl && post.mediaType === "IMAGE" && (
            <button type="button" className="block w-full bg-black" onClick={() => setOpen(true)}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={post.mediaUrl}
                alt={post.caption.slice(0, 80)}
                className="w-full max-h-[540px] object-cover"
              />
            </button>
          )}

          {post.mediaUrl && post.mediaType === "DOCUMENT" && (
            <div className="mx-4 mb-3 p-4 rounded-2xl border border-[var(--line)] bg-[var(--bg-input)] flex items-center gap-3">
              <div className="w-12 h-12 rounded-xl bg-violet-500/20 text-violet-300 flex flex-col items-center justify-center shrink-0">
                <FileText className="w-5 h-5" />
                <span className="text-[9px] font-bold">{extLabel?.slice(0, 5)}</span>
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium truncate">{post.fileName || "Attachment"}</p>
                <p className="text-xs text-[var(--muted)]">
                  {extLabel} · {formatBytes(post.mediaSize)}
                </p>
              </div>
              <a
                href={`${post.mediaUrl}?download=1`}
                className="flex items-center gap-1.5 text-xs font-semibold px-3 py-2 rounded-xl bg-[var(--bg-hover)] hover:bg-[var(--accent)] hover:text-white transition"
              >
                <Download className="w-4 h-4" /> Download
              </a>
            </div>
          )}

          <div className="px-4 pt-3 pb-4 space-y-3">
            <p className={`text-sm leading-relaxed whitespace-pre-wrap ${compact ? "line-clamp-4" : ""}`}>
              {post.caption}
            </p>

            {details.link && (
              <a
                href={details.link}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center gap-2 text-xs text-[var(--accent-2)] hover:underline bg-[var(--bg-input)] px-3 py-2 rounded-xl truncate"
              >
                <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">{details.link}</span>
              </a>
            )}

            {details.tags && details.tags.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {details.tags.map((tag) => {
                  const clean = tag.replace(/^#/, "");
                  return (
                    <Link
                      key={clean}
                      href={`/search?q=${encodeURIComponent(clean)}`}
                      className="text-[11px] font-medium px-2.5 py-0.5 rounded-full bg-[var(--bg-input)] text-[var(--accent-2)] hover:bg-[var(--bg-hover)] transition"
                    >
                      #{clean}
                    </Link>
                  );
                })}
              </div>
            )}

            <div className="flex items-center gap-4 text-[var(--muted)] pt-1 border-t border-[var(--line)]">
              <button
                type="button"
                onClick={() => toggle("like")}
                className="flex items-center gap-1.5 hover:text-[var(--accent)] transition"
              >
                <Heart
                  className={`w-5 h-5 ${post.liked ? "fill-[var(--accent)] text-[var(--accent)] scale-110" : ""}`}
                />
                <span className="text-xs font-medium">{post.likeCount}</span>
              </button>
              <Link
                href={`/p/${post.id}`}
                className="flex items-center gap-1.5 hover:text-[var(--ink)] transition"
              >
                <MessageCircle className="w-5 h-5" />
                <span className="text-xs font-medium">{post.commentCount}</span>
              </Link>
              <span className="flex items-center gap-1 text-xs" title="Views">
                <Eye className="w-4 h-4" />
                {post.views ?? 0}
              </span>
              <button
                type="button"
                onClick={share}
                className="flex items-center gap-1.5 hover:text-[var(--ink)] transition"
                aria-label="Copy share link"
              >
                <Share2 className="w-4 h-4" />
                {copied && <span className="text-[11px] text-[var(--accent-2)]">Copied!</span>}
              </button>
              <button
                type="button"
                onClick={() => toggle("bookmark")}
                className="ml-auto hover:text-[var(--accent-2)] transition"
                aria-label="Bookmark"
              >
                <Bookmark
                  className={`w-5 h-5 ${post.bookmarked ? "fill-[var(--accent-2)] text-[var(--accent-2)]" : ""}`}
                />
              </button>
            </div>

            {!compact && details.allowComments !== false && (
              <form onSubmit={sendComment} className="space-y-2">
                {kind === "STORY" && <div className="flex gap-2 overflow-x-auto no-scrollbar" aria-label="Quick reactions">{["❤️", "😂", "🔥", "👏", "😍", "🥹", "✨"].map((emoji) => <button key={emoji} type="button" onClick={() => setComment((value) => `${value}${emoji}`)} className="shrink-0 rounded-full bg-[var(--bg-input)] border border-[var(--line)] px-2.5 py-1.5 text-lg hover:scale-110 transition" aria-label={`Add ${emoji} reaction`}>{emoji}</button>)}</div>}
                <div className="flex gap-2">
                  <input
                    value={comment}
                    onChange={(e) => setComment(e.target.value)}
                    placeholder="Write a comment..."
                    className="flex-1 input-surface rounded-xl px-3 py-2 text-sm"
                  />
                  <button
                    type="submit"
                    className="text-sm font-semibold text-[var(--accent)] px-2 hover:brightness-125"
                  >
                    Post
                  </button>
                </div>
                {commentError && <p className="text-[11px] text-red-400">{commentError}</p>}
              </form>
            )}
            {!compact && details.allowComments === false && (
              <p className="text-[11px] text-[var(--muted)] italic">Comments are turned off for this post.</p>
            )}
          </div>
        </>
      )}

      {open && post.mediaUrl && (post.mediaType === "IMAGE" || post.mediaType === "VIDEO") && (
        <Lightbox src={post.mediaUrl} type={post.mediaType} onClose={() => setOpen(false)} />
      )}
      {shareOpen && <div className="fixed inset-0 z-[60] bg-black/60 backdrop-blur-sm grid place-items-center p-4" onMouseDown={(event) => { if (event.target === event.currentTarget) setShareOpen(false); }}><div role="dialog" aria-modal="true" aria-label="Share post" className="card w-full max-w-sm p-5 space-y-3"><h2 className="display font-bold text-xl">Share this {kind.toLowerCase()}</h2><button type="button" onClick={() => { setShareOpen(false); router.push(`/messages?share=${encodeURIComponent(`${window.location.origin}${post.sharePath}`)}`); }} className="w-full rounded-xl bg-[var(--bg-input)] p-3 text-left text-sm hover:bg-[var(--bg-hover)]">Send in a Postrr chat</button><button type="button" onClick={copyShareLink} className="w-full rounded-xl bg-[var(--bg-input)] p-3 text-left text-sm hover:bg-[var(--bg-hover)]">{copied ? "Link copied" : "Copy link"}</button><button type="button" onClick={() => setShareOpen(false)} className="w-full text-sm text-[var(--muted)] py-2">Cancel</button></div></div>}
    </article>
  );
}
