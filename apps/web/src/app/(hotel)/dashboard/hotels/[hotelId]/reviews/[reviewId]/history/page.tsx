import Link from "next/link";

import { apiGet } from "@/lib/api/server";
import type { ReviewHistoryResponse } from "@/features/reviews/types";

export const instant = false;

const actionLabels: Record<string, string> = {
  REVIEW_SUBMITTED: "Review submitted",
  REVIEW_HIDDEN: "Review hidden",
  REVIEW_UNHIDDEN: "Review published",
  REVIEW_DELETED: "Review deleted",
  REVIEW_RESTORED: "Review restored as hidden",
};

export default async function ReviewHistoryPage({
  params,
  searchParams,
}: {
  params: Promise<{ hotelId: string; reviewId: string }>;
  searchParams: Promise<{ cursor?: string | string[] }>;
}) {
  const { hotelId, reviewId } = await params;
  const query = await searchParams;

  const cursor = typeof query.cursor === "string" ? query.cursor : undefined;

  const suffix = cursor ? `?cursor=${encodeURIComponent(cursor)}` : "";

  const history = await apiGet<ReviewHistoryResponse>(
    `/hotels/${encodeURIComponent(hotelId)}` +
      `/reviews/${encodeURIComponent(reviewId)}/history${suffix}`,
  );

  const reviewsPath = `/dashboard/hotels/${hotelId}/reviews`;
  const historyPath = `${reviewsPath}/${reviewId}/history`;

  return (
    <>
      <Link href={reviewsPath} className="text-sm underline">
        Back to reviews
      </Link>

      <h1 className="mt-5 text-2xl font-semibold">Review history</h1>

      <ol className="mt-6 space-y-4">
        {history.items.map((event) => (
          <li key={event.id} className="rounded-xl border bg-white p-5">
            <h2 className="font-semibold">
              {actionLabels[event.action] ?? event.action}
            </h2>

            <p className="mt-2 text-sm text-slate-600">
              {new Date(event.createdAt).toISOString()}
            </p>

            <p className="mt-1 text-sm text-slate-600">
              {event.actorType === "USER"
                ? `Administrator: ${event.actorId}`
                : event.actorType === "GUEST"
                  ? "Guest"
                  : "System"}
            </p>

            {event.reason && <p className="mt-3">{event.reason}</p>}

            {event.changes != null && (
              <details className="mt-3">
                <summary className="cursor-pointer text-sm">
                  Recorded changes
                </summary>

                <pre className="mt-2 overflow-x-auto rounded-lg bg-slate-50 p-3 text-xs">
                  {JSON.stringify(event.changes, null, 2)}
                </pre>
              </details>
            )}
          </li>
        ))}
      </ol>

      <nav aria-label="History pages" className="mt-6 flex gap-4">
        {cursor && <Link href={historyPath}>Latest events</Link>}

        {history.nextCursor && (
          <Link
            href={`${historyPath}?cursor=${encodeURIComponent(
              history.nextCursor,
            )}`}
          >
            Older events
          </Link>
        )}
      </nav>
    </>
  );
}
