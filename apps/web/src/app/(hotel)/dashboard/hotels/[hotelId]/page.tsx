import Link from "next/link";

import { apiGet, requireUser } from "@/lib/api/server";
import type { HotelSummary } from "@/lib/api-types";
import { CreateInvitation } from "@/features/invitations/components/create-invitation";
import { HotelOnboardingForm } from "@/features/onboarding/components/hotel-onboarding-form";

export const instant = false;

export default async function HotelDashboardPage({
  params,
}: {
  params: Promise<{ hotelId: string }>;
}) {
  const user = await requireUser();
  const { hotelId } = await params;

  const hotel = await apiGet<HotelSummary>(
    `/hotels/${encodeURIComponent(hotelId)}`,
  );

  return (
    <>
      <Link href="/dashboard" className="text-sm underline">
        Back to hotels
      </Link>

      <h1 className="mt-5 text-3xl font-semibold">{hotel.name}</h1>

      <p className="mt-2 text-slate-600">Hotel dashboard</p>

      {user.platformRole === "SUPER_ADMIN" && (
        <Link
          href={`/dashboard/hotels/${hotel.id}/administrators`}
          className="underline"
        >
          Manage administrators
        </Link>
      )}

      <br/>

      <Link
        href={`/dashboard/hotels/${hotel.id}/audit-log`}
        className="underline"
      >
        View audit log
      </Link>

      {hotel.isActive && !hotel.deletedAt && (
        <div className="mt-8">
          <CreateInvitation hotelId={hotel.id} />
        </div>
      )}

      {user.platformRole === "SUPER_ADMIN" &&
        hotel.isActive &&
        !hotel.deletedAt && (
          <section className="mt-8">
            <h2 className="mb-4 text-xl font-semibold">
              Invite a hotel administrator
            </h2>

            <HotelOnboardingForm key={hotel.id} hotelId={hotel.id} />
          </section>
        )}

      <section className="mt-8 rounded-xl border bg-white p-6">
        <h2 className="font-semibold">Guest reviews</h2>

        <p className="mt-2 text-slate-600">
          View guest feedback, moderate reviews, and check their history.
        </p>

        <Link
          href={`/dashboard/hotels/${hotel.id}/reviews`}
          className="mt-4 inline-block rounded-lg border px-4 py-2 hover:bg-slate-50"
        >
          Manage reviews
        </Link>
      </section>
    </>
  );
}
