// Shown at once while a CRM page loads.
export default function Loading() {
  return (
    <div className="mx-auto w-full max-w-7xl animate-pulse space-y-4 px-4 py-5 sm:px-6" role="status" aria-label="Loading">
      <div className="h-9 w-full max-w-3xl rounded-lg bg-muted" />
      <div className="h-7 w-48 rounded bg-muted" />
      <div className="grid gap-3 sm:grid-cols-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="h-20 rounded-xl bg-muted" />
        ))}
      </div>
      <div className="h-64 rounded-xl bg-muted" />
    </div>
  );
}
