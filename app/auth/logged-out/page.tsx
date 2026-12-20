import Link from "next/link";
import { Logo } from "@/components/brand/Logo";

export default function LoggedOutPage() {
  return (
    <div className="min-h-screen flex items-center justify-center p-6">
      <div className="card max-w-md w-full p-8 text-center space-y-4">
        <Logo className="w-12 h-12 mx-auto" />
        <h1 className="display text-2xl font-bold">You are signed out</h1>
        <p className="text-sm text-[var(--muted)]">Your Postrr session cookie has been cleared.</p>
        <Link href="/auth/signin" className="accent-btn inline-block rounded-2xl px-5 py-3 text-sm">
          Sign in again
        </Link>
      </div>
    </div>
  );
}
