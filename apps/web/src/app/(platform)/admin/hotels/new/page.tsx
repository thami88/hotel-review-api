import Link from "next/link";

import { HotelOnboardingForm } from "@/features/onboarding/components/hotel-onboarding-form";
import { apiGet } from "@/lib/api/server";

export const instant = false;

export default async function CreateHotelPage() {
  await apiGet<{ allowed: boolean }>("/admin/access");

  return (
    <main className="mx-auto max-w-2xl p-6 text-slate-900">
      <Link href="/dashboard" className="text-sm underline">
        Back to dashboard
      </Link>

      <h1 className="mt-6 text-3xl font-semibold">Create hotel</h1>

      <p className="mb-6 mt-2 text-slate-600">
        Add the hotel and invite its first administrator.
      </p>

      <HotelOnboardingForm />
    </main>
  );
}
