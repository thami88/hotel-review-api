import Link from "next/link";
import { notFound } from "next/navigation";

import { apiGet } from "@/lib/api/server";
import type { HotelSummary } from "@/lib/api-types";

import type {
  AdminInvitationItem,
  HotelMember,
  ManagementPage,
} from "@/features/access-management/types";

import { ReasonActionForm } from "@/features/access-management/components/reason-action-form";
import { HotelOnboardingForm } from "@/features/onboarding/components/hotel-onboarding-form";

export const instant = false;

type View = "members" | "invitations";
type InvitationFilter = "OUTSTANDING" | "ALL";

type Props = {
  params: Promise<{ hotelId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

function single(value: string | string[] | undefined) {
  if (Array.isArray(value)) notFound();
  return value;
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

export default async function AdministratorsPage({
  params,
  searchParams,
}: Props) {
  // Check this page directly, even though the dashboard has a layout.
  await apiGet<{ allowed: boolean }>("/admin/access");

  const { hotelId } = await params;
  const query = await searchParams;

  const viewValue = single(query.view) ?? "members";
  const statusValue = single(query.status) ?? "OUTSTANDING";
  const cursor = single(query.cursor);

  if (viewValue !== "members" && viewValue !== "invitations") {
    notFound();
  }

  if (statusValue !== "OUTSTANDING" && statusValue !== "ALL") {
    notFound();
  }

  const view: View = viewValue;
  const status: InvitationFilter = statusValue;

  const encodedHotelId = encodeURIComponent(hotelId);
  const hotelPath = `/dashboard/hotels/${encodedHotelId}`;
  const basePath = `${hotelPath}/administrators`;
  const apiPath = `/admin/hotels/${encodedHotelId}`;

  function pageHref(
    nextView: View,
    nextStatus: InvitationFilter = "OUTSTANDING",
    nextCursor?: string,
  ) {
    const search = new URLSearchParams({ view: nextView });

    if (nextView === "invitations") {
      search.set("status", nextStatus);
    }

    if (nextCursor) {
      search.set("cursor", nextCursor);
    }

    return `${basePath}?${search.toString()}`;
  }

  const listQuery = new URLSearchParams();

  if (cursor) {
    listQuery.set("cursor", cursor);
  }

  if (view === "invitations") {
    listQuery.set("status", status);
  }

  const queryString = listQuery.toString();
  const suffix = queryString ? `?${queryString}` : "";

  const [hotel, members, invitations] = await Promise.all([
    apiGet<HotelSummary>(`/hotels/${encodedHotelId}`),

    view === "members"
      ? apiGet<ManagementPage<HotelMember>>(`${apiPath}/members${suffix}`)
      : Promise.resolve(null),

    view === "invitations"
      ? apiGet<ManagementPage<AdminInvitationItem>>(
          `${apiPath}/invitations${suffix}`,
        )
      : Promise.resolve(null),
  ]);

  const hotelAvailable = hotel.isActive && hotel.deletedAt === null;

  const nextCursor = members?.nextCursor ?? invitations?.nextCursor ?? null;

  return (
    <main className="mx-auto max-w-4xl space-y-6 p-6">
      <Link href={hotelPath} className="underline">
        Back to hotel
      </Link>

      <header className="space-y-1">
        <h1 className="text-2xl font-semibold">Manage administrators</h1>
        <p className="text-slate-600">{hotel.name}</p>
      </header>

      {!hotelAvailable && (
        <p className="rounded border border-amber-300 bg-amber-50 p-3">
          This hotel is inactive. New invitations and access restoration are
          unavailable. Existing memberships can still be disabled.
        </p>
      )}

      <nav aria-label="Administrator management" className="flex gap-4">
        <Link
          href={pageHref("members")}
          aria-current={view === "members" ? "page" : undefined}
          className="underline"
        >
          Members
        </Link>

        <Link
          href={pageHref("invitations")}
          aria-current={view === "invitations" ? "page" : undefined}
          className="underline"
        >
          Invitations
        </Link>
      </nav>

      {members && (
        <section className="space-y-4">
          <h2 className="text-xl font-semibold">Hotel administrators</h2>

          {members.items.length === 0 && <p>No memberships on this page.</p>}

          {members.items.map((member) => {
            const accountAvailable =
              member.user.isActive && member.user.deletedAt === null;

            const isSuperAdmin = member.user.platformRole === "SUPER_ADMIN";

            const restriction = isSuperAdmin
              ? "This user has global access through their super-admin role."
              : !member.isActive && !hotelAvailable
                ? "Reactivate the hotel before restoring this membership."
                : !member.isActive && !accountAvailable
                  ? "The user account must be active before restoring access."
                  : null;

            return (
              <article
                key={`${member.id}:${member.version}`}
                className="space-y-4 rounded border p-4"
              >
                <div>
                  <h3 className="font-semibold">{member.user.name}</h3>
                  <p className="break-all text-sm">{member.user.email}</p>

                  <p className="mt-2 text-sm">
                    Membership: {member.isActive ? "Enabled" : "Disabled"}
                  </p>

                  {!accountAvailable && (
                    <p className="text-sm text-amber-800">
                      User account is inactive or deleted.
                    </p>
                  )}
                </div>

                {restriction ? (
                  <p className="text-sm text-slate-600">{restriction}</p>
                ) : (
                  <ReasonActionForm
                    path={`${apiPath}/members/${member.id}/access`}
                    buttonLabel={
                      member.isActive
                        ? "Disable hotel access"
                        : "Restore hotel access"
                    }
                    values={{
                      action: member.isActive ? "DISABLE" : "RESTORE",
                      expectedVersion: member.version,
                    }}
                  />
                )}
              </article>
            );
          })}
        </section>
      )}

      {invitations && (
        <section className="space-y-6">
          {hotelAvailable && (
            <section className="space-y-3 rounded border p-4">
              <h2 className="text-xl font-semibold">Invite an administrator</h2>

              <p className="text-sm text-slate-600">
                To replace an outstanding invitation, submit the same email
                address. Previous invitation links will stop working.
              </p>

              <HotelOnboardingForm key={hotel.id} hotelId={hotel.id} />
            </section>
          )}

          <div className="space-y-3">
            <h2 className="text-xl font-semibold">Invitations</h2>

            <nav aria-label="Invitation filter" className="flex gap-4">
              <Link
                href={pageHref("invitations", "OUTSTANDING")}
                aria-current={status === "OUTSTANDING" ? "page" : undefined}
                className="underline"
              >
                Outstanding
              </Link>

              <Link
                href={pageHref("invitations", "ALL")}
                aria-current={status === "ALL" ? "page" : undefined}
                className="underline"
              >
                All invitations
              </Link>
            </nav>

            {status === "OUTSTANDING" && (
              <p className="text-sm text-slate-600">
                Includes pending and expired invitations.
              </p>
            )}
          </div>

          {invitations.items.length === 0 && (
            <p>No invitations on this page.</p>
          )}

          {invitations.items.map((invitation) => {
            const canRevoke =
              invitation.status === "PENDING" ||
              invitation.status === "EXPIRED";

            return (
              <article
                key={`${invitation.id}:${invitation.status}`}
                className="space-y-4 rounded border p-4"
              >
                <div className="space-y-1">
                  <h3 className="break-all font-semibold">
                    {invitation.email}
                  </h3>

                  <p className="text-sm">
                    Status: {invitation.status.toLowerCase()}
                  </p>

                  <p className="text-sm text-slate-600">
                    Created: {formatDate(invitation.createdAt)}
                  </p>

                  <p className="text-sm text-slate-600">
                    Expires: {formatDate(invitation.expiresAt)}
                  </p>

                  {invitation.acceptedAt && (
                    <p className="text-sm">
                      Accepted: {formatDate(invitation.acceptedAt)}
                    </p>
                  )}

                  {invitation.revokedAt && (
                    <p className="text-sm">
                      Revoked: {formatDate(invitation.revokedAt)}
                    </p>
                  )}
                </div>

                {canRevoke && (
                  <ReasonActionForm
                    path={`${apiPath}/invitations/${invitation.id}/revoke`}
                    buttonLabel="Revoke invitation"
                  />
                )}

                {invitation.status === "ACCEPTED" && (
                  <p className="text-sm text-slate-600">
                    To remove this administrator’s hotel access, disable their
                    membership in the Members tab.
                  </p>
                )}
              </article>
            );
          })}
        </section>
      )}

      <nav aria-label="Pagination" className="flex gap-4">
        {cursor && (
          <Link href={pageHref(view, status)} className="underline">
            First page
          </Link>
        )}

        {nextCursor && (
          <Link href={pageHref(view, status, nextCursor)} className="underline">
            Next page
          </Link>
        )}
      </nav>
    </main>
  );
}
