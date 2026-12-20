"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Search } from "lucide-react";
import { PostCard, type PostCardData } from "@/components/feed/PostCard";

const KINDS = ["ALL", "POST", "PHOTO", "REEL", "JOB", "FILE"] as const;

function SearchInner() {
  const params = useSearchParams();
  const initialQ = params.get("q") || "";
  const [q, setQ] = useState(initialQ);
  const [author, setAuthor] = useState(params.get("author") || "");
  const [kind, setKind] = useState<(typeof KINDS)[number]>("ALL");
  const [searched, setSearched] = useState(false);
  const [result, setResult] = useState<{
    users: Array<{ username: string; name: string; bio?: string; image?: string }>;
    posts: PostCardData[];
  }>({ users: [], posts: [] });

  async function execute(nextQ = q, nextAuthor = author, nextKind = kind) {
    const sp = new URLSearchParams();
    if (nextQ.trim()) sp.set("q", nextQ.trim());
    if (nextAuthor.trim()) sp.set("author", nextAuthor.trim());
    if (nextKind !== "ALL") sp.set("kind", nextKind);
    const res = await fetch(`/api/search?${sp.toString()}`);
    if (res.ok) {
      setResult(await res.json());
      setSearched(true);
    }
  }

  useEffect(() => {
    if (initialQ) {
      const t = setTimeout(() => {
        void execute(initialQ, author, kind);
      }, 0);
      return () => clearTimeout(t);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialQ]);

  return (
    <div className="space-y-5">
      <div>
        <p className="text-xs uppercase tracking-[0.22em] text-[var(--accent-2)] font-semibold">
          Discover
        </p>
        <h1 className="display text-3xl font-bold">Search Postrr</h1>
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          void execute();
        }}
        className="card p-4 space-y-3"
      >
        <div className="grid sm:grid-cols-[1fr_180px_auto] gap-2">
          <div className="relative">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-[var(--muted)]" />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="People, captions, tags, companies, filenames..."
              className="w-full input-surface rounded-xl pl-9 pr-3 py-2.5 text-sm"
            />
          </div>
          <input
            value={author}
            onChange={(e) => setAuthor(e.target.value)}
            placeholder="@username filter"
            className="input-surface rounded-xl px-3 py-2.5 text-sm"
          />
          <button className="accent-btn rounded-xl px-5 py-2.5 text-sm">Search</button>
        </div>
        <div className="flex gap-1.5 overflow-x-auto no-scrollbar">
          {KINDS.map((k) => (
            <button
              key={k}
              type="button"
              onClick={() => {
                setKind(k);
                void execute(q, author, k);
              }}
              className={`px-3 py-1 rounded-full text-xs font-semibold border transition ${
                kind === k
                  ? "pill-active"
                  : "border-[var(--line)] bg-[var(--bg-input)] text-[var(--muted)]"
              }`}
            >
              {k === "ALL" ? "All" : k[0] + k.slice(1).toLowerCase() + "s"}
            </button>
          ))}
        </div>
      </form>

      {result.users.length > 0 && (
        <section className="space-y-2">
          <h2 className="text-sm font-bold">People</h2>
          <div className="grid sm:grid-cols-2 gap-2">
            {result.users.map((user) => (
              <Link
                key={user.username}
                href={`/u/${user.username}`}
                className="card card-hover p-3 flex items-center gap-3"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={
                    user.image ||
                    `https://api.dicebear.com/9.x/initials/svg?seed=${user.username}`
                  }
                  alt=""
                  className="w-10 h-10 rounded-full object-cover"
                />
                <div className="min-w-0">
                  <p className="font-semibold text-sm truncate">{user.name}</p>
                  <p className="text-xs text-[var(--muted)] truncate">@{user.username}</p>
                </div>
              </Link>
            ))}
          </div>
        </section>
      )}

      <section className="space-y-3">
        <h2 className="text-sm font-bold">Posts</h2>
        {result.posts.map((post) => (
          <PostCard key={post.id} post={post} />
        ))}
        {searched && result.posts.length === 0 && result.users.length === 0 && (
          <p className="card p-6 text-center text-sm text-[var(--muted)]">
            No results found. Try another keyword or filter.
          </p>
        )}
      </section>
    </div>
  );
}

export default function SearchPage() {
  return (
    <Suspense fallback={<p className="text-sm text-[var(--muted)]">Loading search...</p>}>
      <SearchInner />
    </Suspense>
  );
}
