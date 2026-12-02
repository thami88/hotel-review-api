import Link from "next/link";
import { notFound } from "next/navigation";

import { apiGet } from "@/lib/api/server";
import type { HotelSummary } from "@/lib/api-types";
import type { AuditLogResponse } from "@/features/audit-log/types";

export const instant = false;

type Props = {
  params: Promise<{ hotelId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

const categories = [
  ["Hotel", "Hotel"],
  ["User", "Accounts"],
  ["HotelMembership", "Administrator access"],
  ["Review", "Reviews"],
  ["ReviewInvitation", "Guest invitations"],
  ["AdminInvitation", "Administrator invitations"],
] as const;

function single(value: string | string[] | undefined) {
  if (Array.isArray(value)) notFound();
  return value?.trim() || undefined;
}

function label(value: string) {
  return value
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replaceAll("_", " ")
    .toLowerCase()
    .replace(/^\w/, (character) => character.toUpperCase());
}

function formatDate(value: string) {
  return (
    new Intl.DateTimeFormat("en-GB", {
      dateStyle: "medium",
      timeStyle: "short",
      timeZone: "UTC",
    }).format(new Date(value)) + " UTC"
  );
}

function validDay(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;

  const date = new Date(`${value}T00:00:00.000Z`);

  return (
    !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value
  );
}

export default async function AuditLogPage({ params, searchParams }: Props) {
  const { hotelId } = await params;
  const query = await searchParams;

  const filters = {
    entityType: single(query.entityType),
    actorType: single(query.actorType),
    from: single(query.from),
    to: single(query.to),
  };

  const cursor = single(query.cursor);
  const encodedHotelId = encodeURIComponent(hotelId);

  const hotelPath = `/dashboard/hotels/${encodedHotelId}`;
  const basePath = `${hotelPath}/audit-log`;

  const apiQuery = new URLSearchParams();

  for (const [key, value] of Object.entries(filters)) {
    if (value) apiQuery.set(key, value);
  }

  if (cursor) apiQuery.set("cursor", cursor);

  const queryString = apiQuery.toString();
  const suffix = queryString ? `?${queryString}` : "";

  const invalidDate = [filters.from, filters.to].some(
    (value) => value !== undefined && !validDay(value),
  );

  const filterError = invalidDate
    ? "Choose valid start and end dates."
    : filters.from && filters.to && filters.from > filters.to
      ? "The start date must not be after the end date."
      : null;

  // Both backend endpoints independently enforce hotel access.
  const [hotel, events] = await Promise.all([
    apiGet<HotelSummary>(`/hotels/${encodedHotelId}`),

    filterError
      ? Promise.resolve(null)
      : apiGet<AuditLogResponse>(
          `/hotels/${encodedHotelId}/audit-events${suffix}`,
        ),
  ]);

  function pageHref(nextCursor?: string) {
    const search = new URLSearchParams(apiQuery);
    search.delete("cursor");

    if (nextCursor) search.set("cursor", nextCursor);

    const value = search.toString();
    return value ? `${basePath}?${value}` : basePath;
  }

  return (
    <main className="mx-auto max-w-4xl space-y-6 p-6">
      <Link href={hotelPath} className="underline">
        Back to hotel
      </Link>

      <header className="space-y-1">
        <h1 className="text-2xl font-semibold">Audit log</h1>
        <p className="text-slate-600">{hotel.name}</p>
      </header>

      <form
        key={queryString}
        action={basePath}
        method="get"
        className="grid gap-4 rounded border p-4 sm:grid-cols-2"
      >
        <label className="space-y-1">
          <span className="block font-medium">Category</span>

          <select
            name="entityType"
            defaultValue={filters.entityType ?? ""}
            className="w-full rounded border p-2"
          >
            <option value="">All categories</option>

            {categories.map(([value, text]) => (
              <option key={value} value={value}>
                {text}
              </option>
            ))}
          </select>
        </label>

        <label className="space-y-1">
          <span className="block font-medium">Performed by</span>

          <select
            name="actorType"
            defaultValue={filters.actorType ?? ""}
            className="w-full rounded border p-2"
          >
            <option value="">Everyone</option>
            <option value="USER">Users</option>
            <option value="GUEST">Guests</option>
            <option value="SYSTEM">System</option>
          </select>
        </label>

        <label className="space-y-1">
          <span className="block font-medium">From date — UTC</span>

          <input
            type="date"
            name="from"
            defaultValue={filters.from ?? ""}
            className="w-full rounded border p-2"
          />
        </label>

        <label className="space-y-1">
          <span className="block font-medium">Through date — UTC</span>

          <input
            type="date"
            name="to"
            defaultValue={filters.to ?? ""}
            className="w-full rounded border p-2"
          />
        </label>

        <div className="flex items-center gap-4 sm:col-span-2">
          <button
            type="submit"
            className="rounded bg-slate-900 px-4 py-2 text-white"
          >
            Apply filters
          </button>

          <Link href={basePath} className="underline">
            Clear filters
          </Link>
        </div>
      </form>

      {filterError && (
        <p role="alert" className="text-red-700">
          {filterError}
        </p>
      )}

      {events && (
        <>
          <p className="text-sm text-slate-600">
            Names show current account names. Recorded user IDs are available in
            each event’s details.
          </p>

          {events.items.length === 0 && (
            <p>No events match these filters on this page.</p>
          )}

          <section aria-label="Audit events" className="space-y-4">
            {events.items.map((event) => {
              const actor =
                event.actorType === "USER"
                  ? (event.actorName ?? "User")
                  : label(event.actorType);

              return (
                <article
                  key={event.id}
                  className="space-y-3 rounded border p-4"
                >
                  <header>
                    <h2 className="font-semibold">{label(event.action)}</h2>

                    <p className="text-sm text-slate-600">
                      {actor} ·{" "}
                      <time dateTime={event.createdAt}>
                        {formatDate(event.createdAt)}
                      </time>
                    </p>
                  </header>

                  {event.reason && (
                    <p className="whitespace-pre-wrap">
                      <span className="font-medium">Reason: </span>
                      {event.reason}
                    </p>
                  )}

                  <details className="space-y-3">
                    <summary className="cursor-pointer">Event details</summary>

                    <dl className="space-y-2 break-all text-sm">
                      <div>
                        <dt className="font-medium">Event ID</dt>
                        <dd>{event.id}</dd>
                      </div>

                      <div>
                        <dt className="font-medium">
                          {label(event.entityType)} ID
                        </dt>
                        <dd>{event.entityId}</dd>
                      </div>

                      {event.actorId && (
                        <div>
                          <dt className="font-medium">Actor ID</dt>
                          <dd>{event.actorId}</dd>
                        </div>
                      )}
                    </dl>

                    {event.changes && (
                      <div className="space-y-2">
                        <p className="text-sm font-medium">Recorded changes</p>

                        <pre className="overflow-x-auto rounded bg-slate-50 p-3 text-xs">
                          {JSON.stringify(event.changes, null, 2)}
                        </pre>
                      </div>
                    )}
                  </details>
                </article>
              );
            })}
          </section>

          <nav aria-label="Audit pagination" className="flex gap-4">
            {cursor && (
              <Link href={pageHref()} className="underline">
                Newest matching events
              </Link>
            )}

            {events.nextCursor && (
              <Link href={pageHref(events.nextCursor)} className="underline">
                Older events
              </Link>
            )}
          </nav>
        </>
      )}
    </main>
  );
}
