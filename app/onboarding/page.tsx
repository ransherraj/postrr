"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { getSession } from "next-auth/react";
import { Logo } from "@/components/brand/Logo";

export default function OnboardingPage() {
  const router = useRouter();
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    setError("");
    const form = new FormData(e.currentTarget);
    try {
      const res = await fetch("/api/me/onboarding", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          username: String(form.get("username")),
          name: String(form.get("name")),
          bio: String(form.get("bio")),
          role: "ADMIN",
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Could not finish onboarding");
        setSubmitting(false);
        return;
      }
      // Refresh the JWT's onboardingComplete claim before middleware sees the
      // destination route, otherwise it can redirect straight back here.
      await getSession();
      router.replace("/");
      router.refresh();
    } catch {
      setError("Could not reach Postrr. Check your connection and try again.");
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center p-6">
      <form onSubmit={onSubmit} aria-busy={submitting} className="card max-w-md w-full p-8 space-y-4">
        <Logo />
        <h1 className="display text-2xl font-bold">Choose your handle</h1>
        <p className="text-sm text-[var(--muted)]">
          Role fields sent from this form are ignored. Everyone starts as USER.
        </p>
        <input name="name" required disabled={submitting} placeholder="Display name" className="w-full bg-white/5 rounded-xl px-3 py-2 disabled:opacity-60" />
        <input name="username" required disabled={submitting} placeholder="username" className="w-full bg-white/5 rounded-xl px-3 py-2 disabled:opacity-60" />
        <textarea name="bio" disabled={submitting} placeholder="Short bio" className="w-full bg-white/5 rounded-xl px-3 py-2 min-h-24 disabled:opacity-60" />
        {error && <p role="alert" className="text-sm text-red-400">{error}</p>}
        <button disabled={submitting} className="accent-btn w-full rounded-2xl py-3 inline-flex items-center justify-center gap-2 disabled:opacity-70 disabled:cursor-wait">
          {submitting && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
          {submitting ? "Setting up your account…" : "Enter Postrr"}
        </button>
        {submitting && <p role="status" aria-live="polite" className="text-center text-xs text-[var(--muted)]">Saving your profile and opening your feed. This can take a few seconds.</p>}
      </form>
    </div>
  );
}
