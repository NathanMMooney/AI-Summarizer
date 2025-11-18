export default function ErrorBanner({ message, onDismiss }) {
  if (!message) return null;
  return (
    <div
      role="alert"
      className="flex items-start justify-between gap-3 rounded-lg border border-red-500 bg-red-900/40 px-3 py-2 text-sm"
    >
      <div className="leading-snug">
        <strong className="font-semibold">Error:</strong> {message}
      </div>
      <button
        type="button"
        onClick={onDismiss}
        className="rounded bg-red-950/50 px-2 py-1 text-xs hover:bg-red-900/60"
        aria-label="Dismiss error"
      >
        Dismiss
      </button>
    </div>
  );
}
