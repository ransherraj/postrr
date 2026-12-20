"use client";

import { useEffect, useState } from "react";

type Item = {
  id: string;
  type: string;
  createdAt: string;
  actor: { username: string | null; name: string | null } | null;
};

export default function NotificationsPage() {
  const [items, setItems] = useState<Item[]>([]);

  useEffect(() => {
    fetch("/api/notifications")
      .then((r) => r.json())
      .then((data) => setItems(data.items ?? []));
    void fetch("/api/notifications", { method: "POST" });
  }, []);

  return (
    <div className="space-y-4">
      <h1 className="display text-3xl font-bold">Alerts</h1>
      {items.map((item) => (
        <div key={item.id} className="card p-4 text-sm">
          <p>
            <span className="font-semibold">@{item.actor?.username}</span> · {item.type.toLowerCase()}
          </p>
          <p className="text-xs text-[var(--muted)]">{new Date(item.createdAt).toLocaleString()}</p>
        </div>
      ))}
      {items.length === 0 && <p className="text-sm text-[var(--muted)]">You are caught up.</p>}
    </div>
  );
}
