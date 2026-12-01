import Link from "next/link";

import { apiGet } from "@/lib/api/server";
import { ReviewActions } from "@/features/reviews/components/review-actions";
import type { ReviewListResponse } from "@/features/reviews/types";

export const instant = false;

const filters = [
  { value: "active", label: "All active" },
  { value: "published", label: "Published" },
  { value: "hidden", label: "Hidden" },
  { value: "deleted", label: "Deleted" },
];

export default async function ReviewsPage({
  params,
  searchParams,
}: {
  params: Promise<{ hotelId: string }>;
  searchParams: Promise<{
    status?: string | string[];
    cursor?: string | string[];
  }>;
}) {
  const { hotelId } = await params;
  const query = await searchParams;

  const status =
    filters.find((filter) => filter.value === query.status)?.value ?? "active";

  const cursor = typeof query.cursor === "string" ? query.cursor : undefined;

  const apiQuery = new URLSearchParams({ status });

  if (cursor) {
    apiQuery.set("cursor", cursor);
  }

  const result = await apiGet<ReviewListResponse>(
    `/hotels/${encodeURIComponent(hotelId)}/reviews?${apiQuery}`,
  );

  const basePath = `/dashboard/hotels/${hotelId}/reviews`;

  return (
    <>
      <Link href={`/dashboard/hotels/${hotelId}`} className="text-sm underline">
        Back to hotel
      </Link>

      <h1 className="mt-5 text-2xl font-semibold">Guest reviews</h1>

      <nav aria-label="Review filters" className="mt-5 flex flex-wrap gap-3">
        {filters.map((filter) => (
          <Link
            key={filter.value}
            href={`${basePath}?status=${filter.value}`}
            aria-current={status === filter.value ? "page" : undefined}
            className={`rounded-lg border px-4 py-2 ${
              status === filter.value ? "bg-slate-900 text-white" : "bg-white"
            }`}
          >
            {filter.label}
          </Link>
        ))}
      </nav>

      {status === "deleted" && (
        <p className="mt-4 text-sm text-slate-600">
          Restored reviews move to the Hidden list.
        </p>
      )}

      <div className="mt-6 space-y-4">
        {result.items.length === 0 && (
          <p className="rounded-xl border bg-white p-6">
            No reviews in this category.
          </p>
        )}

        {result.items.map((review) => (
          <article
            key={`${review.id}:${review.version}`}
            className="rounded-xl border bg-white p-6"
          >
            <div className="flex flex-wrap justify-between gap-3">
              <div>
                <h2 className="font-semibold">{review.displayName}</h2>

                <p className="mt-1 text-sm text-slate-600">
                  {review.rating} / 5 stars
                </p>
              </div>

              <span className="text-sm text-slate-600">
                {review.deletedAt
                  ? "Deleted"
                  : review.visibility === "PUBLISHED"
                    ? "Published"
                    : "Hidden"}
              </span>
            </div>

            <p className="mt-4 whitespace-pre-wrap wrap-break-words">
              {review.comment}
            </p>

            {review.deleteReason && (
              <p className="mt-3 text-sm text-slate-600">
                Deletion reason: {review.deleteReason}
              </p>
            )}

            <Link
              href={`${basePath}/${review.id}/history`}
              className="mt-4 inline-block text-sm underline"
            >
              View history
            </Link>

            <ReviewActions hotelId={hotelId} review={review} />
          </article>
        ))}
      </div>

      <nav aria-label="Review pages" className="mt-6 flex gap-4">
        {cursor && (
          <Link href={`${basePath}?status=${status}`}>First page</Link>
        )}

        {result.nextCursor && (
          <Link
            href={`${basePath}?status=${status}&cursor=${encodeURIComponent(
              result.nextCursor,
            )}`}
          >
            Next page
          </Link>
        )}
      </nav>
    </>
  );
}
