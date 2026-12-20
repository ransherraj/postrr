"use client";

export default function ErrorPage({ reset }: { reset: () => void }) {
  return (
    <div className="min-h-screen flex items-center justify-center p-6">
      <div className="card p-8 text-center space-y-3">
        <h1 className="display text-2xl font-bold">Something broke</h1>
        <button onClick={reset} className="accent-btn rounded-xl px-4 py-2 text-sm">
          Try again
        </button>
      </div>
    </div>
  );
}
