"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Bell, Camera, Lock, Palette, Shield, User } from "lucide-react";
import { signOut } from "next-auth/react";
import { useGlobalLoader } from "@/components/providers";
import { formatPostDateTime } from "@/lib/posts";

type SafetyUser = { id: string; name: string | null; username: string | null; image: string | null };
type SettingsTab = "profile" | "privacy" | "notifications" | "appearance" | "safety" | "account";
type SocialLinks = { instagram: string; linkedin: string; x: string; youtube: string; github: string; tiktok: string };

export default function SettingsPage() {
  const { applyTheme } = useGlobalLoader();
  const [tab, setTab] = useState<SettingsTab>("profile");
  const [name, setName] = useState("");
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [role, setRole] = useState("USER");
  const [createdAt, setCreatedAt] = useState("");
  const [bio, setBio] = useState("");
  const [location, setLocation] = useState("");
  const [website, setWebsite] = useState("");
  const [designation, setDesignation] = useState("");
  const [socialLinks, setSocialLinks] = useState<SocialLinks>({ instagram: "", linkedin: "", x: "", youtube: "", github: "", tiktok: "" });
  const [image, setImage] = useState("");
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [isPrivate, setIsPrivate] = useState(false);
  const [allowMessagesFrom, setAllowMessagesFrom] = useState<"EVERYONE" | "FOLLOWERS" | "NOBODY">("EVERYONE");
  const [showActivityStatus, setShowActivityStatus] = useState(true);
  const [notifyLikes, setNotifyLikes] = useState(true);
  const [notifyComments, setNotifyComments] = useState(true);
  const [notifyFollows, setNotifyFollows] = useState(true);
  const [notifyMessages, setNotifyMessages] = useState(true);
  const [theme, setTheme] = useState<"dark" | "midnight" | "light">("dark");
  const [safety, setSafety] = useState<{
    blocked: SafetyUser[];
    restricted: SafetyUser[];
    muted: SafetyUser[];
  }>({ blocked: [], restricted: [], muted: [] });
  const [message, setMessage] = useState("");
  const [deleteConfirmation, setDeleteConfirmation] = useState("");
  const [deleting, setDeleting] = useState(false);

  async function load() {
    const res = await fetch("/api/me?safety=1");
    if (!res.ok) return;
    const data = await res.json();
    setName(data.name ?? "");
    setUsername(data.username ?? "");
    setEmail(data.email ?? "");
    setRole(data.role ?? "USER");
    setCreatedAt(data.createdAt ?? "");
    setBio(data.bio ?? "");
    setLocation(data.location ?? "");
    setWebsite(data.website ?? "");
    setDesignation(data.designation ?? "");
    setSocialLinks({ instagram: "", linkedin: "", x: "", youtube: "", github: "", tiktok: "", ...(data.socialLinks ?? {}) });
    setImage(data.image ?? "");
    setIsPrivate(Boolean(data.isPrivate));
    setAllowMessagesFrom(data.allowMessagesFrom ?? "EVERYONE");
    setShowActivityStatus(data.showActivityStatus !== false);
    setNotifyLikes(data.notifyLikes !== false);
    setNotifyComments(data.notifyComments !== false);
    setNotifyFollows(data.notifyFollows !== false);
    setNotifyMessages(data.notifyMessages !== false);
    setTheme(data.theme ?? "dark");
    if (data.safety) setSafety(data.safety);
  }

  useEffect(() => {
    const t = setTimeout(() => {
      void load();
    }, 0);
    return () => clearTimeout(t);
  }, []);

  async function save(e?: React.FormEvent) {
    e?.preventDefault();
    setMessage("");
    const res = await fetch("/api/me", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name,
        username,
        bio,
        location,
        website,
        designation,
        socialLinks,
        ...(image ? { image } : {}),
        isPrivate,
        allowMessagesFrom,
        showActivityStatus,
        notifyLikes,
        notifyComments,
        notifyFollows,
        notifyMessages,
        theme,
        role: "ADMIN", // ignored server-side
      }),
    });
    const data = await res.json();
    if (res.ok) {
      applyTheme(data.theme || theme);
      setMessage(`Settings saved. Your role remains ${data.role}.`);
    } else {
      setMessage(data.error || "Could not save settings.");
    }
  }

  async function uploadProfilePhoto(file: File | null) {
    if (!file) return;
    setMessage("");
    if (!new Set(["image/jpeg", "image/png", "image/webp"]).has(file.type)) {
      setMessage("Choose a JPEG, PNG, or WebP image.");
      return;
    }
    setUploadingAvatar(true);
    try {
      const bitmap = await createImageBitmap(file);
      const scale = Math.min(1, 640 / Math.max(bitmap.width, bitmap.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      const context = canvas.getContext("2d");
      if (!context) throw new Error("Could not process this image.");
      context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      bitmap.close();
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/webp", 0.82));
      if (!blob) throw new Error("Could not compress this image.");
      const photo = new File([blob], `${file.name.replace(/\.[^.]+$/, "")}.webp`, { type: "image/webp" });
      if (photo.size > 3 * 1024 * 1024) throw new Error("Profile photos must be under 3 MB after compression.");

      const presign = await fetch("/api/uploads/presign", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ filename: photo.name, mimeType: photo.type, size: photo.size, allowAnyFile: false }),
      });
      const target = await presign.json();
      if (!presign.ok) throw new Error(target.error || "Could not prepare profile photo upload.");
      if (target.driver === "local" || target.driver === "mongodb") {
        const form = new FormData();
        form.set("key", target.key);
        form.set("file", photo);
        if (target.driver === "mongodb") { form.set("chunkIndex", "0"); form.set("totalChunks", "1"); }
        const upload = await fetch(target.uploadUrl, { method: "POST", body: form });
        if (!upload.ok) { const error = await upload.json().catch(() => ({})); throw new Error(error.error || "Profile photo upload failed."); }
      } else {
        const upload = await fetch(target.uploadUrl, { method: "PUT", headers: target.headers, body: photo });
        if (!upload.ok) throw new Error("Profile photo upload failed.");
      }
      const complete = await fetch("/api/uploads/complete", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ uploadId: target.uploadId }) });
      const uploaded = await complete.json();
      if (!complete.ok) throw new Error(uploaded.error || "Could not verify profile photo upload.");
      setImage(uploaded.url);
      setMessage("Photo uploaded. Save profile to apply it.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not upload profile photo.");
    } finally {
      setUploadingAvatar(false);
    }
  }

  async function toggleSafety(u: SafetyUser, action: "block" | "restrict" | "mute") {
    if (!u.username) return;
    await fetch(`/api/users/${u.username}/${action}`, { method: "POST" });
    await load();
  }

  async function deleteAccount() {
    if (deleteConfirmation !== username || deleting) return;
    setDeleting(true);
    setMessage("");
    try {
      const res = await fetch("/api/me", { method: "DELETE" });
      const data = await res.json();
      if (!res.ok) {
        setMessage(data.error || "Could not delete your account.");
        setDeleting(false);
        return;
      }
      try { localStorage.removeItem("postrr.e2ee.rsa.v1"); } catch { /* storage may be unavailable */ }
      await signOut({ callbackUrl: "/auth/logged-out?deleted=1" });
    } catch {
      setMessage("Could not reach Postrr. Your account was not deleted; please try again.");
      setDeleting(false);
    }
  }

  const tabs: { id: SettingsTab; label: string; icon: typeof User }[] = [
    { id: "profile", label: "Profile", icon: User },
    { id: "privacy", label: "Privacy", icon: Lock },
    { id: "notifications", label: "Alerts", icon: Bell },
    { id: "appearance", label: "Theme", icon: Palette },
    { id: "safety", label: "Safety", icon: Shield },
    { id: "account", label: "Account", icon: User },
  ];

  return (
    <div className="space-y-5">
      <div>
        <p className="text-xs uppercase tracking-[0.22em] text-[var(--accent-2)] font-semibold">
          Preferences
        </p>
        <h1 className="display text-3xl font-bold">Settings</h1>
      </div>

      <div className="flex gap-1.5 overflow-x-auto no-scrollbar pb-1">
        {tabs.map((t) => {
          const Icon = t.icon;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`px-3.5 py-2 rounded-full text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap border transition ${
                tab === t.id
                  ? "pill-active"
                  : "border-[var(--line)] bg-[var(--bg-input)] text-[var(--muted)]"
              }`}
            >
              <Icon className="w-3.5 h-3.5" /> {t.label}
            </button>
          );
        })}
      </div>

      {tab === "profile" && (
        <form onSubmit={save} className="card p-6 space-y-4">
          <div className="flex items-center gap-4">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={image || `https://api.dicebear.com/9.x/initials/svg?seed=${username || "u"}`}
              alt=""
              className="w-16 h-16 rounded-2xl object-cover ring-2 ring-[var(--line)]"
            />
            <div className="flex-1">
              <label className="inline-flex items-center gap-2 rounded-xl border border-[var(--line)] px-3 py-2 text-xs font-semibold cursor-pointer hover:bg-[var(--bg-hover)]"><Camera className="w-4 h-4" />{uploadingAvatar ? "Uploading photo…" : "Choose profile photo"}<input type="file" accept="image/jpeg,image/png,image/webp" disabled={uploadingAvatar} className="sr-only" onChange={(event) => { const file = event.target.files?.[0] ?? null; event.target.value = ""; void uploadProfilePhoto(file); }} /></label>
              <label className="block text-xs text-[var(--muted)]">Username</label><input value={username} onChange={(event) => setUsername(event.target.value.toLowerCase().replace(/[^a-z0-9_]/g, ""))} minLength={3} maxLength={24} pattern="[a-z0-9_]+" className="mt-1 w-full input-surface rounded-xl px-3 py-2 text-sm" aria-label="Username" /><p className="text-[10px] text-[var(--muted)]">3–24 letters, numbers or underscores. Must be available.</p>
              <input
                value={image}
                onChange={(e) => setImage(e.target.value)}
                placeholder="Avatar image URL (https://...)"
                className="mt-1.5 w-full input-surface rounded-xl px-3 py-1.5 text-xs"
              />
            </div>
          </div>
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Display name" className="w-full input-surface rounded-xl px-3 py-2.5 text-sm" />
          <textarea value={bio} onChange={(e) => setBio(e.target.value)} placeholder="Short bio (max 280 chars)" className="w-full input-surface rounded-xl px-3 py-2.5 text-sm min-h-24" />
          <div className="grid sm:grid-cols-2 gap-3">
            <div><input list="profile-designations" value={designation} onChange={(e) => setDesignation(e.target.value)} placeholder="Designation (e.g. Product designer)" maxLength={120} className="w-full input-surface rounded-xl px-3 py-2.5 text-sm" /><datalist id="profile-designations"><option value="Founder" /><option value="Software engineer" /><option value="Product designer" /><option value="Product manager" /><option value="Creator" /><option value="Student" /><option value="Researcher" /></datalist></div>
            <input value={location} onChange={(e) => setLocation(e.target.value)} placeholder="Address or location" className="input-surface rounded-xl px-3 py-2.5 text-sm" />
            <input value={website} onChange={(e) => setWebsite(e.target.value)} placeholder="https://example.com" className="input-surface rounded-xl px-3 py-2.5 text-sm" />
          </div>
          <fieldset className="rounded-2xl border border-[var(--line)] p-4 space-y-3"><legend className="px-2 text-sm font-semibold">Social links</legend><p className="text-xs text-[var(--muted)]">Add full URLs. Leave any field blank to hide it.</p><div className="grid sm:grid-cols-2 gap-3">{(["instagram", "linkedin", "x", "youtube", "github", "tiktok"] as const).map((network) => <input key={network} type="url" value={socialLinks[network]} onChange={(event) => setSocialLinks((current) => ({ ...current, [network]: event.target.value }))} placeholder={`https://${network === "x" ? "x.com" : `${network}.com`}/…`} className="input-surface rounded-xl px-3 py-2.5 text-sm" aria-label={`${network} profile URL`} />)}</div></fieldset>
          <button disabled={uploadingAvatar} className="accent-btn rounded-xl px-5 py-2.5 text-sm disabled:opacity-50">Save profile</button>
        </form>
      )}

      {tab === "privacy" && (
        <form onSubmit={save} className="card p-6 space-y-4 text-sm">
          <label className="flex items-center justify-between gap-4 cursor-pointer">
            <div>
              <p className="font-medium">Private account</p>
              <p className="text-xs text-[var(--muted)]">Only followers can see your posts.</p>
            </div>
            <input type="checkbox" checked={isPrivate} onChange={(e) => setIsPrivate(e.target.checked)} className="w-4 h-4 accent-[var(--accent)]" />
          </label>
          <label className="flex items-center justify-between gap-4 cursor-pointer">
            <div>
              <p className="font-medium">Show activity status</p>
              <p className="text-xs text-[var(--muted)]">Let others know when you were active.</p>
            </div>
            <input type="checkbox" checked={showActivityStatus} onChange={(e) => setShowActivityStatus(e.target.checked)} className="w-4 h-4 accent-[var(--accent)]" />
          </label>
          <div className="space-y-1">
            <p className="font-medium">Who can message you</p>
            <select
              value={allowMessagesFrom}
              onChange={(e) => setAllowMessagesFrom(e.target.value as "EVERYONE" | "FOLLOWERS" | "NOBODY")}
              className="w-full input-surface rounded-xl px-3 py-2.5 text-sm"
            >
              <option value="EVERYONE">Everyone</option>
              <option value="FOLLOWERS">Followers only</option>
              <option value="NOBODY">Nobody</option>
            </select>
          </div>
          <button className="accent-btn rounded-xl px-5 py-2.5 text-sm">Save privacy</button>
        </form>
      )}

      {tab === "notifications" && (
        <form onSubmit={save} className="card p-6 space-y-4 text-sm">
          {[
            { label: "Likes", value: notifyLikes, set: setNotifyLikes },
            { label: "Comments & replies", value: notifyComments, set: setNotifyComments },
            { label: "New followers", value: notifyFollows, set: setNotifyFollows },
            { label: "Direct & group messages", value: notifyMessages, set: setNotifyMessages },
          ].map((row) => (
            <label key={row.label} className="flex items-center justify-between cursor-pointer">
              <span>{row.label}</span>
              <input
                type="checkbox"
                checked={row.value}
                onChange={(e) => row.set(e.target.checked)}
                className="w-4 h-4 accent-[var(--accent)]"
              />
            </label>
          ))}
          <button className="accent-btn rounded-xl px-5 py-2.5 text-sm">Save alerts</button>
        </form>
      )}

      {tab === "appearance" && (
        <form onSubmit={save} className="card p-6 space-y-4">
          <div className="grid sm:grid-cols-3 gap-3">
            {(
              [
                { id: "dark", label: "Obsidian Dark", desc: "Warm sunset accent" },
                { id: "midnight", label: "Midnight Blue", desc: "Electric cyan glow" },
                { id: "light", label: "Clean Light", desc: "Crisp daytime contrast" },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => {
                  setTheme(opt.id);
                  applyTheme(opt.id);
                }}
                className={`p-4 rounded-2xl border text-left transition ${
                  theme === opt.id ? "pill-active" : "border-[var(--line)] bg-[var(--bg-input)]"
                }`}
              >
                <p className="font-semibold text-sm">{opt.label}</p>
                <p className="text-xs text-[var(--muted)] mt-0.5">{opt.desc}</p>
              </button>
            ))}
          </div>
          <button className="accent-btn rounded-xl px-5 py-2.5 text-sm">Save theme</button>
        </form>
      )}

      {tab === "safety" && (
        <div className="space-y-4">
          {(
            [
              { title: "Blocked users", key: "blocked", action: "block", label: "Unblock" },
              { title: "Restricted users", key: "restricted", action: "restrict", label: "Unrestrict" },
              { title: "Muted users", key: "muted", action: "mute", label: "Unmute" },
            ] as const
          ).map((group) => (
            <section key={group.key} className="card p-5 space-y-3">
              <h2 className="font-bold text-sm">
                {group.title} ({safety[group.key].length})
              </h2>
              {safety[group.key].length === 0 ? (
                <p className="text-xs text-[var(--muted)]">None yet.</p>
              ) : (
                safety[group.key].map((u) => (
                  <div key={u.id} className="flex items-center gap-3 text-sm">
                    <Link href={`/u/${u.username}`} className="font-medium hover:underline flex-1">
                      @{u.username}
                    </Link>
                    <button
                      type="button"
                      onClick={() => void toggleSafety(u, group.action)}
                      className="text-xs px-3 py-1 rounded-lg bg-[var(--bg-input)] border border-[var(--line)] hover:bg-[var(--bg-hover)]"
                    >
                      {group.label}
                    </button>
                  </div>
                ))
              )}
            </section>
          ))}
        </div>
      )}

      {tab === "account" && (
        <div className="space-y-4">
        <section className="card p-6 space-y-3 text-sm">
          <div className="flex justify-between">
            <span className="text-[var(--muted)]">Email</span>
            <span>{email}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-[var(--muted)]">Username</span>
            <span>@{username}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-[var(--muted)]">Role (server-enforced)</span>
            <span className="font-semibold text-[var(--accent-2)]">{role}</span>
          </div>
          {createdAt && (
            <div className="flex justify-between">
              <span className="text-[var(--muted)]">Joined</span>
              <span>{formatPostDateTime(createdAt)}</span>
            </div>
          )}
        </section>
        <section className="card p-6 space-y-3 text-sm border border-red-500/30">
          <h2 className="font-bold text-red-400">Delete account</h2>
          <p className="text-[var(--muted)]">Your account and associated database records will be deleted immediately. This cannot be undone.</p>
          <label className="block space-y-2">
            <span className="text-xs text-[var(--muted)]">Type <strong>{username}</strong> to confirm.</span>
            <input value={deleteConfirmation} onChange={(e) => setDeleteConfirmation(e.target.value)} disabled={deleting} autoComplete="off" className="w-full input-surface rounded-xl px-3 py-2.5" />
          </label>
          <button type="button" onClick={() => void deleteAccount()} disabled={deleting || !username || deleteConfirmation !== username} className="rounded-xl px-4 py-2.5 text-sm font-semibold bg-red-600 text-white disabled:opacity-50 disabled:cursor-not-allowed">
            {deleting ? "Deleting account…" : "Delete my account"}
          </button>
          {deleting && <p role="status" className="text-xs text-[var(--muted)]">Removing your account and signing you out…</p>}
        </section>
        </div>
      )}

      {message && <p className="text-sm text-[var(--accent-2)]">{message}</p>}
    </div>
  );
}
