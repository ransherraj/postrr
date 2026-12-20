"use client";

import { useEffect, useState } from "react";

type Report = {
  id: string;
  reason: string;
  status: string;
  targetType: string;
  targetId: string;
  reporter: { username: string | null };
};

type Audit = {
  id: string;
  action: string;
  entityType: string;
  createdAt: string;
  actor: { username: string | null } | null;
};

export default function AdminPage() {
  const [reports, setReports] = useState<Report[]>([]);
  const [audit, setAudit] = useState<Audit[]>([]);
  const [auditAllowed, setAuditAllowed] = useState(true);
  const [roleUserId, setRoleUserId] = useState("");
  const [role, setRole] = useState("MODERATOR");
  const [message, setMessage] = useState("");

  async function refresh() {
    const [r, a] = await Promise.all([fetch("/api/admin/reports"), fetch("/api/admin/audit")]);
    if (r.ok) setReports((await r.json()).items ?? []);
    if (a.ok) {
      setAudit((await a.json()).items ?? []);
      setAuditAllowed(true);
    } else if (a.status === 403) {
      setAuditAllowed(false);
    }
  }

  useEffect(() => {
    let active = true;
    Promise.all([fetch("/api/admin/reports"), fetch("/api/admin/audit")]).then(
      async ([r, a]) => {
        if (!active) return;
        if (r.ok) setReports((await r.json()).items ?? []);
        if (a.ok) {
          setAudit((await a.json()).items ?? []);
          setAuditAllowed(true);
        } else if (a.status === 403) {
          setAuditAllowed(false);
        }
      },
    );
    return () => {
      active = false;
    };
  }, []);

  async function moderate(id: string, status: "RESOLVED" | "DISMISSED" | "REVIEWING") {
    const res = await fetch("/api/admin/reports", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, status }),
    });
    if (!res.ok) {
      const data = await res.json();
      setMessage(data.error || "Action failed");
      return;
    }
    await refresh();
  }

  async function hidePost(postId: string, hide: boolean) {
    const res = await fetch(`/api/posts/${postId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ hide }),
    });
    const data = await res.json();
    setMessage(res.ok ? `Post ${hide ? "hidden" : "restored"}` : data.error || "Action failed");
    await refresh();
  }

  async function assignRole(e: React.FormEvent) {
    e.preventDefault();
    if (!roleUserId.trim()) return;
    const res = await fetch(`/api/admin/users/${roleUserId.trim()}/role`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ role }),
    });
    const data = await res.json();
    setMessage(res.ok ? `Role set to ${data.role}` : data.error);
    await refresh();
  }

  return (
    <div className="space-y-6">
      <h1 className="display text-3xl font-bold">Moderation</h1>
      {message && <p className="text-xs text-[var(--accent-2)]">{message}</p>}
      <section className="space-y-3">
        {reports.length === 0 && (
          <p className="card p-4 text-sm text-[var(--muted)]">No reports in queue.</p>
        )}
        {reports.map((report) => (
          <div key={report.id} className="card p-4 text-sm space-y-2">
            <p>
              {report.targetType} · {report.reason} · {report.status}
            </p>
            <p className="text-xs text-[var(--muted)]">
              by @{report.reporter.username} · {report.targetId}
            </p>
            <div className="flex flex-wrap gap-2">
              <button onClick={() => moderate(report.id, "REVIEWING")} className="text-xs bg-white/8 rounded-lg px-2 py-1">
                Review
              </button>
              <button onClick={() => moderate(report.id, "RESOLVED")} className="text-xs bg-white/8 rounded-lg px-2 py-1">
                Resolve
              </button>
              <button onClick={() => moderate(report.id, "DISMISSED")} className="text-xs bg-white/8 rounded-lg px-2 py-1">
                Dismiss
              </button>
              {report.targetType === "POST" && (
                <button
                  onClick={() => hidePost(report.targetId, true)}
                  className="text-xs bg-red-500/20 text-red-300 rounded-lg px-2 py-1"
                >
                  Hide post
                </button>
              )}
            </div>
          </div>
        ))}
      </section>
      {auditAllowed && (
        <>
          <form onSubmit={assignRole} className="card p-4 space-y-2">
            <h2 className="font-semibold">Assign role (admin only)</h2>
            <input
              value={roleUserId}
              onChange={(e) => setRoleUserId(e.target.value)}
              placeholder="User id"
              className="w-full bg-white/5 rounded-lg px-3 py-2 text-sm"
            />
            <select value={role} onChange={(e) => setRole(e.target.value)} className="bg-white/5 rounded-lg px-3 py-2 text-sm">
              <option value="USER">USER</option>
              <option value="MODERATOR">MODERATOR</option>
              <option value="ADMIN">ADMIN</option>
            </select>
            <button className="accent-btn rounded-xl px-4 py-2 text-sm">Save role</button>
          </form>
          <section className="space-y-2">
            <h2 className="font-semibold">Audit log</h2>
            {audit.map((item) => (
              <p key={item.id} className="text-xs text-[var(--muted)]">
                {item.action} · {item.entityType} · @{item.actor?.username ?? "system"} · {new Date(item.createdAt).toLocaleString()}
              </p>
            ))}
          </section>
        </>
      )}
    </div>
  );
}
