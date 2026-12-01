import Link from "next/link";

import { apiGet, requireUser } from "@/lib/api/server";
import type { HotelListResponse } from "@/lib/api-types";

export const instant = false;

export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ cursor?: string | string[] }>;
}) {
  const user = await requireUser();
  const params = await searchParams;

  const cursor = typeof params.cursor === "string" ? params.cursor : undefined;

  const query = cursor ? `?cursor=${encodeURIComponent(cursor)}` : "";

  const hotels = await apiGet<HotelListResponse>(`/hotels${query}`);

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-2xl font-semibold">
          {user.platformRole === "SUPER_ADMIN" ? "All hotels" : "Your hotels"}
        </h1>

        {user.platformRole === "SUPER_ADMIN" && (
          <Link
            href="/admin/hotels/new"
            className="rounded-lg border bg-white px-4 py-2 text-sm"
          >
            Add hotel
          </Link>
        )}
      </div>

      <p className="mt-2 text-slate-600">
        Select a hotel to open its dashboard.
      </p>

      {hotels.items.length === 0 ? (
        <p className="mt-8 rounded-xl border bg-white p-6">
          No hotels are available. Contact your platform administrator if you
          need access.
        </p>
      ) : (
        <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {hotels.items.map((hotel) => (
            <Link
              key={hotel.id}
              href={`/dashboard/hotels/${hotel.id}`}
              prefetch={false}
              className="rounded-xl border bg-white p-6 transition hover:border-slate-500"
            >
              <h2 className="text-lg font-semibold">{hotel.name}</h2>

              <p className="mt-2 text-sm text-slate-600">
                {hotel.deletedAt
                  ? "Deleted"
                  : hotel.isActive
                    ? "Active"
                    : "Suspended"}
              </p>
            </Link>
          ))}
        </div>
      )}

      <nav aria-label="Hotel pages" className="mt-6 flex gap-4">
        {cursor && <Link href="/dashboard">First page</Link>}

        {hotels.nextCursor && (
          <Link
            href={`/dashboard?cursor=${encodeURIComponent(hotels.nextCursor)}`}
          >
            Next page
          </Link>
        )}
      </nav>
    </>
  );
}
