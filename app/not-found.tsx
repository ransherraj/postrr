import Link from "next/link";

export default function NotFound() {
  return (
    <div className="min-h-screen flex items-center justify-center p-6">
      <div className="card p-8 text-center space-y-3">
        <h1 className="display text-2xl font-bold">Not found</h1>
        <Link href="/" className="text-[var(--accent)] text-sm">
          Back to feed
        </Link>
      </div>
    </div>
  );
}
