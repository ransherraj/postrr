"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useSession } from "next-auth/react";
import { ChevronLeft, ChevronRight, Plus, X } from "lucide-react";
import { PostCard, type PostCardData } from "@/components/feed/PostCard";
import { formatPostDateTime, formatRelativeTime } from "@/lib/posts";

export type FeedTab = "home" | "following" | "popular" | "reels" | "jobs" | "files";

export function StoryBar() {
  const [stories, setStories] = useState<PostCardData[]>([]);
  const [activeIdx, setActiveIdx] = useState<number | null>(null);

  useEffect(() => {
    fetch("/api/posts?tab=stories", { headers: { "x-silent": "1" } })
      .then((r) => (r.ok ? r.json() : { items: [] }))
      .then((d) => setStories(d.items ?? []))
      .catch(() => {});
  }, []);

  const current = activeIdx !== null ? stories[activeIdx] : null;

  return (
    <>
      <div className="card p-3 flex items-center gap-3 overflow-x-auto no-scrollbar">
        <Link
          href="/compose?kind=STORY"
          className="flex flex-col items-center gap-1.5 shrink-0 w-16 group"
        >
          <div className="w-14 h-14 rounded-full bg-[var(--bg-input)] border border-dashed border-[var(--accent)] flex items-center justify-center group-hover:bg-[var(--bg-hover)] transition">
            <Plus className="w-5 h-5 text-[var(--accent)]" />
          </div>
          <span className="text-[11px] font-medium truncate w-full text-center">Your story</span>
        </Link>
        {stories.map((story, idx) => (
          <div key={story.id} className="flex flex-col items-center gap-1.5 shrink-0 w-16 group">
            <div className="relative story-ring rounded-full transition-transform group-hover:scale-105">
              <Link href={`/u/${story.author.username}`} aria-label={`Open @${story.author.username}'s profile`} className="block rounded-full">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={
                  story.author.image ||
                  `https://api.dicebear.com/9.x/initials/svg?seed=${story.author.username}`
                }
                alt=""
                className="w-14 h-14 rounded-full object-cover ring-2 ring-[var(--bg-raised)]"
              />
              </Link>
              <button type="button" onClick={() => setActiveIdx(idx)} aria-label={`View @${story.author.username}'s story`} className="absolute -bottom-1 -right-1 rounded-full bg-[var(--accent)] text-[#140700] text-[9px] font-bold px-1.5 py-0.5 ring-2 ring-[var(--bg-raised)]">View</button>
            </div>
            <Link href={`/u/${story.author.username}`} className="text-[11px] truncate w-full text-center text-[var(--muted)] hover:text-[var(--accent-2)]">
              @{story.author.username}
            </Link>
          </div>
        ))}
        {stories.length === 0 && (
          <p className="text-xs text-[var(--muted)] px-2">
            No active stories right now — post a 24h story!
          </p>
        )}
      </div>

      {current && activeIdx !== null && (
        <div
          className="fixed inset-0 z-[90] bg-black/92 backdrop-blur-md flex items-center justify-center p-4"
          onClick={() => setActiveIdx(null)}
          role="dialog"
        >
          <div
            className="relative max-w-md w-full rounded-3xl overflow-hidden bg-[#111] border border-white/15 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-2.5 p-4 bg-gradient-to-b from-black/80 to-transparent absolute inset-x-0 top-0 z-10">
              <Link href={`/u/${current.author.username}`} className="shrink-0 rounded-full">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={
                  current.author.image ||
                  `https://api.dicebear.com/9.x/initials/svg?seed=${current.author.username}`
                }
                alt=""
                className="w-9 h-9 rounded-full object-cover"
              />
              </Link>
              <div className="min-w-0 flex-1 text-white">
                <Link href={`/u/${current.author.username}`} className="text-xs font-semibold truncate hover:underline">@{current.author.username}</Link>
                <p className="text-[10px] opacity-75">
                  {formatRelativeTime(current.createdAt)} · {formatPostDateTime(current.createdAt)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setActiveIdx(null)}
                className="p-1.5 rounded-full bg-white/10 text-white hover:bg-white/20"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="min-h-[420px] max-h-[75vh] flex items-center justify-center bg-gradient-to-br from-orange-950/70 via-zinc-900 to-violet-950/70 p-6 pt-20">
              {current.mediaUrl && current.mediaType === "VIDEO" ? (
                <video
                  src={current.mediaUrl}
                  autoPlay
                  controls
                  playsInline
                  preload="metadata"
                  className="max-h-[60vh] w-full rounded-2xl object-contain"
                />
              ) : current.mediaUrl && current.mediaType === "IMAGE" ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={current.mediaUrl}
                  alt=""
                  className="max-h-[60vh] w-full rounded-2xl object-contain"
                />
              ) : (
                <p className="text-white text-xl font-semibold text-center leading-snug whitespace-pre-wrap">
                  {current.caption}
                </p>
              )}
            </div>
            {current.mediaUrl && (
              <p className="p-4 text-sm text-white/90 bg-black/70">{current.caption}</p>
            )}

            {activeIdx > 0 && (
              <button
                type="button"
                onClick={() => setActiveIdx(activeIdx - 1)}
                className="absolute left-2 top-1/2 -translate-y-1/2 p-2 rounded-full bg-black/60 text-white"
              >
                <ChevronLeft className="w-5 h-5" />
              </button>
            )}
            {activeIdx < stories.length - 1 && (
              <button
                type="button"
                onClick={() => setActiveIdx(activeIdx + 1)}
                className="absolute right-2 top-1/2 -translate-y-1/2 p-2 rounded-full bg-black/60 text-white"
              >
                <ChevronRight className="w-5 h-5" />
              </button>
            )}
          </div>
        </div>
      )}
    </>
  );
}

export function Feed({ tab = "home" }: { tab?: FeedTab }) {
  const { data: session } = useSession();
  const viewerKey = session?.user?.id ?? "guest";
  const [items, setItems] = useState<PostCardData[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  async function load(next?: string | null, replace = false) {
    setLoading(true);
    const params = new URLSearchParams({ tab });
    if (next) params.set("cursor", next);
    const res = await fetch(`/api/posts?${params.toString()}`);
    if (res.ok) {
      const data = await res.json();
      setItems((prev) => {
        const updated = replace ? data.items ?? [] : [...prev, ...(data.items ?? [])];
        if (!next) { try { sessionStorage.setItem(`postrr.feed.${viewerKey}.${tab}`, JSON.stringify({ items: updated, nextCursor: data.nextCursor ?? null })); } catch { /* cache is optional */ } }
        return updated;
      });
      setCursor(data.nextCursor ?? null);
    }
    setLoading(false);
  }

  useEffect(() => {
    let active = true;
    const cacheKey = `postrr.feed.${viewerKey}.${tab}`;
    const cacheTimer = window.setTimeout(() => {
      try {
        const cached = sessionStorage.getItem(cacheKey);
        if (cached && active) {
          const data = JSON.parse(cached) as { items?: PostCardData[]; nextCursor?: string | null };
          setItems(data.items ?? []);
          setCursor(data.nextCursor ?? null);
          setLoading(false);
        }
      } catch { /* storage may be disabled */ }
    }, 0);
    fetch(`/api/posts?tab=${encodeURIComponent(tab)}`)
      .then((res) => (res.ok ? res.json() : { items: [], nextCursor: null }))
      .then((data) => {
        if (!active) return;
        setItems(data.items ?? []);
        setCursor(data.nextCursor ?? null);
        setLoading(false);
        try { sessionStorage.setItem(cacheKey, JSON.stringify(data)); } catch { /* cache is optional */ }
      })
      .catch(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
      window.clearTimeout(cacheTimer);
    };
  }, [tab, viewerKey]);

  return (
    <div className={tab === "reels" ? "grid sm:grid-cols-2 gap-4" : "space-y-4"}>
      {items.map((post) => (
        <PostCard
          key={post.id}
          post={post}
          compact={tab === "reels"}
          onChange={(next) =>
            setItems((prev) =>
              prev.map((item) => (item.id === post.id ? { ...item, ...next } : item)),
            )
          }
        />
      ))}
      {loading && (
        <p className="text-center text-sm text-[var(--muted)] py-6 col-span-full">
          Loading feed...
        </p>
      )}
      {!loading && items.length === 0 && (
        <div className="card p-8 text-center space-y-3 col-span-full">
          <p className="text-sm text-[var(--muted)]">
            No {tab === "home" ? "posts" : tab} yet. Be the first to publish!
          </p>
          <Link href="/compose" className="inline-block accent-btn rounded-xl px-4 py-2 text-xs">
            Create post
          </Link>
        </div>
      )}
      {cursor && !loading && (
        <button
          type="button"
          onClick={() => void load(cursor)}
          className="col-span-full w-full py-3 rounded-2xl border border-[var(--line)] hover:bg-[var(--bg-hover)] text-sm font-medium transition"
        >
          Load more
        </button>
      )}
    </div>
  );
}
