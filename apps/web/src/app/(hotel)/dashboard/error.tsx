"use client";

export default function DashboardError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <section className="rounded-xl border bg-white p-6 text-slate-900">
      <h2 className="text-lg font-semibold">We couldn’t load this page</h2>

      <p className="mt-2">Please try again in a moment.</p>

      <button
        type="button"
        onClick={reset}
        className="mt-4 rounded-lg border px-4 py-2"
      >
        Try again
      </button>
    </section>
  );
}
