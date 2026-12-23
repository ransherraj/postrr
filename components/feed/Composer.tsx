"use client";

import { useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  Briefcase,
  Camera,
  Clock,
  FileUp,
  Film,
  PenSquare,
  Sparkles,
} from "lucide-react";
import { MAX_MEDIA_BYTES } from "@/lib/constants";
import { BLOCKED_EXTENSIONS, fileExtension, formatBytes } from "@/lib/media";

type PostKind = "POST" | "PHOTO" | "REEL" | "STORY" | "JOB" | "FILE";

async function compressImage(file: File): Promise<File> {
  if (!file.type.startsWith("image/") || file.type === "image/gif") return file;
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, 1920 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    canvas.getContext("2d")?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/webp", 0.82));
    return blob && blob.size < file.size ? new File([blob], `${file.name.replace(/\.[^.]+$/, "")}.webp`, { type: "image/webp" }) : file;
  } catch { return file; }
}

const MODES: { id: PostKind; label: string; icon: typeof PenSquare; hint: string }[] = [
  { id: "POST", label: "Post", icon: PenSquare, hint: "Blog story or update" },
  { id: "PHOTO", label: "Photo", icon: Camera, hint: "Share an image (≤100MB)" },
  { id: "REEL", label: "Reel", icon: Film, hint: "Short vertical video (MP4/WebM)" },
  { id: "STORY", label: "Story", icon: Clock, hint: "Expires after 24 hours" },
  { id: "JOB", label: "Job", icon: Briefcase, hint: "Role, salary & apply link" },
  { id: "FILE", label: "File", icon: FileUp, hint: "Any safe file extension (≤100MB)" },
];

export function Composer() {
  const router = useRouter();
  const search = useSearchParams();
  const initialKind = (search.get("kind")?.toUpperCase() || "POST") as PostKind;
  const [kind, setKind] = useState<PostKind>(
    MODES.some((m) => m.id === initialKind) ? initialKind : "POST",
  );
  const [caption, setCaption] = useState("");
  const [location, setLocation] = useState("");
  const [tags, setTags] = useState("");
  const [mood, setMood] = useState("");
  const [link, setLink] = useState("");
  const [contentWarning, setContentWarning] = useState("");
  const [allowComments, setAllowComments] = useState(true);
  const [company, setCompany] = useState("");
  const [jobLocation, setJobLocation] = useState("");
  const [jobType, setJobType] = useState("Full-time");
  const [salary, setSalary] = useState("");
  const [applyUrl, setApplyUrl] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const allowAnyFile = kind === "FILE" || kind === "JOB";
  const acceptAttr =
    kind === "REEL"
      ? "video/mp4,video/webm"
      : kind === "PHOTO"
        ? "image/jpeg,image/png,image/webp,image/gif"
        : allowAnyFile
          ? "*/*"
          : "image/jpeg,image/png,image/webp,image/gif,video/mp4,video/webm";

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      let uploadId: string | undefined;
      if (file) {
        const uploadFile = await compressImage(file);
        if (uploadFile.size > MAX_MEDIA_BYTES) {
          throw new Error("File must be 100MB or smaller.");
        }
        const ext = fileExtension(uploadFile.name);
        if (allowAnyFile && ext && BLOCKED_EXTENSIONS.has(ext)) {
          throw new Error(`Extension ${ext} is blocked for security reasons.`);
        }
        const presign = await fetch("/api/uploads/presign", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            filename: uploadFile.name,
            mimeType: uploadFile.type || "application/octet-stream",
            size: uploadFile.size,
            allowAnyFile,
          }),
        });
        const target = await presign.json();
        if (!presign.ok) throw new Error(target.error || "Upload rejected");
        if (target.driver === "local" || target.driver === "mongodb") {
          const chunkSize = target.driver === "mongodb" ? 3 * 1024 * 1024 : uploadFile.size;
          const totalChunks = Math.ceil(uploadFile.size / chunkSize);
          for (let chunkIndex = 0; chunkIndex < totalChunks; chunkIndex += 1) {
            const chunk = uploadFile.slice(chunkIndex * chunkSize, Math.min(uploadFile.size, (chunkIndex + 1) * chunkSize), uploadFile.type);
            const form = new FormData();
            form.set("key", target.key);
            form.set("file", new File([chunk], uploadFile.name, { type: uploadFile.type }));
            if (target.driver === "mongodb") {
              form.set("chunkIndex", String(chunkIndex));
              form.set("totalChunks", String(totalChunks));
            }
            const local = await fetch(target.uploadUrl, { method: "POST", body: form });
            if (!local.ok) {
              const localErr = await local.json().catch(() => ({}));
              throw new Error(localErr.error || `Upload failed on part ${chunkIndex + 1} of ${totalChunks}`);
            }
          }
        } else {
          const put = await fetch(target.uploadUrl, {
            method: "PUT",
            headers: target.headers,
            body: uploadFile,
          });
          if (!put.ok) throw new Error("Storage upload failed");
        }
        const complete = await fetch("/api/uploads/complete", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ uploadId: target.uploadId }),
        });
        const verified = await complete.json();
        if (!complete.ok) throw new Error(verified.error || "Verification failed");
        uploadId = verified.uploadId;
      }

      const res = await fetch("/api/posts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kind,
          caption,
          details: {
            location: location.trim() || undefined,
            tags: tags
              .split(",")
              .map((tag) => tag.replace(/^#/, "").trim())
              .filter(Boolean),
            mood: mood.trim() || undefined,
            link: link.trim() || undefined,
            contentWarning: contentWarning.trim() || undefined,
            allowComments,
            ...(kind === "JOB"
              ? {
                  company: company.trim() || undefined,
                  jobLocation: jobLocation.trim() || undefined,
                  jobType: jobType.trim() || undefined,
                  salary: salary.trim() || undefined,
                  applyUrl: applyUrl.trim() || undefined,
                }
              : {}),
          },
          uploadId,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Could not publish");
      router.push(kind === "STORY" ? "/" : `/p/${data.id}`);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not publish");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="card p-6 space-y-5">
      <div>
        <p className="text-xs uppercase tracking-[0.2em] text-[var(--accent-2)] flex items-center gap-1">
          <Sparkles className="w-3.5 h-3.5" /> Create on Postrr
        </p>
        <h1 className="display text-3xl font-bold mt-1">Share something great</h1>
      </div>

      <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
        {MODES.map((m) => {
          const Icon = m.icon;
          const active = kind === m.id;
          return (
            <button
              key={m.id}
              type="button"
              onClick={() => {
                setKind(m.id);
                setFile(null);
              }}
              className={`rounded-2xl px-2 py-3 text-xs font-semibold flex flex-col items-center gap-1.5 border transition ${
                active
                  ? "pill-active"
                  : "border-[var(--line)] bg-[var(--bg-input)] text-[var(--muted)] hover:text-[var(--ink)]"
              }`}
            >
              <Icon className={`w-4 h-4 ${active ? "text-[var(--accent)]" : ""}`} />
              {m.label}
            </button>
          );
        })}
      </div>

      <p className="text-xs text-[var(--muted)]">
        {MODES.find((m) => m.id === kind)?.hint}
      </p>

      <textarea
        required
        value={caption}
        onChange={(e) => setCaption(e.target.value)}
        placeholder={
          kind === "JOB"
            ? "Describe the role, responsibilities, and team..."
            : kind === "STORY"
              ? "What's happening right now? (Visible for 24h)"
              : kind === "FILE"
                ? "Add context or notes for the attached file..."
                : "Write the story, not just the caption..."
        }
        className="w-full min-h-32 input-surface rounded-2xl p-4 text-sm"
      />

      {kind === "JOB" && (
        <div className="grid sm:grid-cols-2 gap-3 p-4 rounded-2xl border border-emerald-500/25 bg-emerald-500/6">
          <input
            value={company}
            onChange={(e) => setCompany(e.target.value)}
            placeholder="Company name"
            className="input-surface rounded-xl px-3 py-2 text-sm"
          />
          <input
            value={jobLocation}
            onChange={(e) => setJobLocation(e.target.value)}
            placeholder="Remote / City"
            className="input-surface rounded-xl px-3 py-2 text-sm"
          />
          <select
            value={jobType}
            onChange={(e) => setJobType(e.target.value)}
            className="input-surface rounded-xl px-3 py-2 text-sm"
          >
            <option value="Full-time">Full-time</option>
            <option value="Part-time">Part-time</option>
            <option value="Contract">Contract</option>
            <option value="Internship">Internship</option>
            <option value="Freelance">Freelance</option>
          </select>
          <input
            value={salary}
            onChange={(e) => setSalary(e.target.value)}
            placeholder="Salary / range (e.g. $90k–$120k)"
            className="input-surface rounded-xl px-3 py-2 text-sm"
          />
          <input
            value={applyUrl}
            onChange={(e) => setApplyUrl(e.target.value)}
            placeholder="https://company.com/apply"
            className="sm:col-span-2 input-surface rounded-xl px-3 py-2 text-sm"
          />
        </div>
      )}

      <div className="grid sm:grid-cols-2 gap-3">
        <input
          value={location}
          onChange={(e) => setLocation(e.target.value)}
          placeholder="Location"
          className="input-surface rounded-xl px-3 py-2 text-sm"
        />
        <input
          value={tags}
          onChange={(e) => setTags(e.target.value)}
          placeholder="tags, comma, separated"
          className="input-surface rounded-xl px-3 py-2 text-sm"
        />
        <input
          value={mood}
          onChange={(e) => setMood(e.target.value)}
          placeholder="Mood (e.g. Inspired, Shipping)"
          className="input-surface rounded-xl px-3 py-2 text-sm"
        />
        <input
          value={link}
          onChange={(e) => setLink(e.target.value)}
          placeholder="External link (https://...)"
          className="input-surface rounded-xl px-3 py-2 text-sm"
        />
        <input
          value={contentWarning}
          onChange={(e) => setContentWarning(e.target.value)}
          placeholder="Optional content warning"
          className="input-surface rounded-xl px-3 py-2 text-sm sm:col-span-2"
        />
      </div>

      <label className="flex items-center gap-2 text-xs text-[var(--muted)] cursor-pointer select-none">
        <input
          type="checkbox"
          checked={allowComments}
          onChange={(e) => setAllowComments(e.target.checked)}
          className="rounded accent-[var(--accent)]"
        />
        Allow comments on this post
      </label>

      <label className="block p-4 rounded-2xl border border-dashed border-[var(--line)] bg-[var(--bg-input)] cursor-pointer hover:border-[var(--accent)] transition">
        <span className="text-sm font-medium block">
          {allowAnyFile
            ? "Attach any safe file (PDF, DOCX, XLSX, ZIP, CSV, image, video… ≤100MB)"
            : "Photo or video up to 100MB"}
        </span>
        {file && (
          <span className="text-xs text-[var(--accent-2)] mt-1 block">
            Selected: {file.name} ({formatBytes(file.size)})
          </span>
        )}
        <input
          type="file"
          accept={acceptAttr}
          className="mt-2 block w-full text-xs text-[var(--muted)]"
          onChange={(e) => setFile(e.target.files?.[0] ?? null)}
        />
      </label>

      {error && <p className="text-sm text-red-400">{error}</p>}
      <button
        disabled={busy}
        className="accent-btn w-full sm:w-auto rounded-2xl px-7 py-3 text-sm disabled:opacity-60"
      >
        {busy ? "Publishing..." : kind === "STORY" ? "Post Story (24h)" : `Publish ${MODES.find((m) => m.id === kind)?.label}`}
      </button>
    </form>
  );
}
