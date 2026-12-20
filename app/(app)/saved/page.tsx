"use client";

import { useEffect, useState } from "react";
import { PostCard, type PostCardData } from "@/components/feed/PostCard";

export default function SavedPage() {
  const [items, setItems] = useState<PostCardData[]>([]);
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    fetch("/api/bookmarks")
      .then((r) => r.json())
      .then((data) => {
        setItems(data.items ?? []);
        setLoaded(true);
      });
  }, []);
  return (
    <div className="space-y-4">
      <h1 className="display text-3xl font-bold">Saved</h1>
      {loaded && items.length === 0 && (
        <p className="card p-6 text-sm text-[var(--muted)]">No saved posts yet.</p>
      )}
      {items.map((post) => (
        <PostCard
          key={post.id}
          post={post}
          onChange={(next) => {
            if (next.bookmarked === false) {
              setItems((prev) => prev.filter((item) => item.id !== post.id));
              return;
            }
            setItems((prev) => prev.map((item) => (item.id === post.id ? { ...item, ...next } : item)));
          }}
        />
      ))}
    </div>
  );
}
