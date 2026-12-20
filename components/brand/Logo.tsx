export function Logo({ className = "w-9 h-9" }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" className={className} aria-hidden>
      <defs>
        <linearGradient id="postrrMark" x1="8" y1="4" x2="58" y2="60" gradientUnits="userSpaceOnUse">
          <stop stopColor="#ff8a4c" />
          <stop offset="1" stopColor="#ff3d1f" />
        </linearGradient>
      </defs>
      <rect width="64" height="64" rx="18" fill="url(#postrrMark)" />
      <path
        d="M18 40.5V16h16.2c7.4 0 12.3 4.3 12.3 11.1 0 6.9-5 11.4-12.6 11.4H26.7V40.5H18zm8.7-19.2v8.4h6.6c3.4 0 5.4-1.7 5.4-4.3 0-2.5-2-4.1-5.3-4.1H26.7z"
        fill="#140700"
      />
      <circle cx="47" cy="46" r="5" fill="#3ee0b1" />
    </svg>
  );
}
