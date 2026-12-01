import type { Metadata } from "next";

import { AcceptInvitation } from "@/features/onboarding/components/accept-invitation";

export const metadata: Metadata = {
  title: "Accept hotel administrator invitation",
  referrer: "no-referrer",
  robots: {
    index: false,
    follow: false,
  },
};

export default function JoinPage() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-50 p-6 text-slate-900">
      <section className="w-full max-w-lg rounded-2xl border bg-white p-8 shadow-sm">
        <AcceptInvitation />
      </section>
    </main>
  );
}
