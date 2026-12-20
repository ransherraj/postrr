"use client";

export function Lightbox({
  src,
  type,
  onClose,
}: {
  src: string;
  type: "IMAGE" | "VIDEO";
  onClose: () => void;
}) {
  return (
    <div
      className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={onClose}
      role="dialog"
    >
      <div className="max-w-5xl w-full" onClick={(e) => e.stopPropagation()}>
        {type === "VIDEO" ? (
          <video src={src} controls autoPlay className="w-full max-h-[85vh] rounded-2xl" />
        ) : (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={src} alt="Post media" className="w-full max-h-[85vh] object-contain rounded-2xl" />
        )}
        <button
          type="button"
          onClick={onClose}
          className="mt-4 mx-auto block text-sm text-white/70 hover:text-white"
        >
          Close
        </button>
      </div>
    </div>
  );
}
