"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Flame, Film, Hash } from "lucide-react";
import { Feed, type FeedTab } from "@/components/feed/Feed";
import { PostCard, type PostCardData } from "@/components/feed/PostCard";

export default function ExplorePage() {
  const [section, setSection] = useState<FeedTab>("popular");
  const [trending, setTrending] = useState<{
    famous: PostCardData[];
    reels: PostCardData[];
    tags: { tag: string; count: number }[];
  }>({ famous: [], reels: [], tags: [] });

  useEffect(() => {
    fetch("/api/posts?tab=trending")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d) setTrending({ famous: d.famous ?? [], reels: d.reels ?? [], tags: d.tags ?? [] });
      });
  }, []);

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs uppercase tracking-[0.22em] text-[var(--accent-2)] font-semibold">
          Discover
        </p>
        <h1 className="display text-3xl sm:text-4xl font-bold">Explore Postrr</h1>
        <p className="text-sm text-[var(--muted)] mt-1">
          Most famous posts, trending reels, jobs, and shared files across the community.
        </p>
      </div>

      {trending.tags.length > 0 && (
        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
          <Hash className="w-4 h-4 text-[var(--accent-2)] shrink-0" />
          {trending.tags.map((item) => (
            <Link
              key={item.tag}
              href={`/search?q=${encodeURIComponent(item.tag)}`}
              className="text-xs font-medium px-3 py-1.5 rounded-full card whitespace-nowrap hover:border-[var(--accent-2)] transition"
            >
              #{item.tag} <span className="text-[var(--muted)]">{item.count}</span>
            </Link>
          ))}
        </div>
      )}

      {trending.reels.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-lg font-bold flex items-center gap-2">
            <Film className="w-5 h-5 text-pink-400" /> Trending Reels
          </h2>
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
            {trending.reels.slice(0, 5).map((r) => (
              <div key={r.id} className="relative rounded-2xl overflow-hidden aspect-[9/14] bg-black border border-[var(--line)] group">
                <Link href={`/p/${r.id}`} aria-label={`Open reel by @${r.author.username}`} className="absolute inset-0">
                {r.mediaUrl && (
                  <video src={r.mediaUrl} muted playsInline preload="none" className="w-full h-full object-cover" />
                )}
                </Link>
                <div className="absolute inset-x-0 bottom-0 p-3 bg-gradient-to-t from-black/90 to-transparent text-white space-y-0.5">
                  <Link href={`/u/${r.author.username}`} className="relative text-xs font-semibold truncate hover:underline">@{r.author.username}</Link>
                  <p className="text-[11px] line-clamp-1 opacity-85">{r.caption}</p>
                  <p className="text-[10px] opacity-70">
                    {r.likeCount} likes · {r.views ?? 0} views
                  </p>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {trending.famous.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-lg font-bold flex items-center gap-2">
            <Flame className="w-5 h-5 text-[var(--accent)]" /> Top Spotlight
          </h2>
          <div className="grid md:grid-cols-2 gap-4">
            {trending.famous.slice(0, 2).map((post) => (
              <PostCard key={post.id} post={post} compact />
            ))}
          </div>
        </section>
      )}

      <section className="space-y-4">
        <div className="flex gap-1.5 overflow-x-auto no-scrollbar">
          {(["popular", "reels", "jobs", "files", "home"] as FeedTab[]).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setSection(t)}
              className={`px-4 py-2 rounded-full text-xs font-semibold capitalize border transition ${
                section === t
                  ? "pill-active"
                  : "border-[var(--line)] bg-[var(--bg-input)] text-[var(--muted)]"
              }`}
            >
              {t === "home" ? "Latest" : t}
            </button>
          ))}
        </div>
        <Feed tab={section} />
      </section>
    </div>
  );
}
