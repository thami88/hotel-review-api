import { GuestReviewForm } from "@/features/reviews/components/guest-review-form";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Leave a hotel review",
  referrer: "no-referrer",
  robots: {
    index: false,
    follow: false,
  },
};

export default function GuestReviewPage() {
  return (
    <main className="min-h-screen bg-slate-50 p-6 text-slate-900">
      <section className="mx-auto max-w-lg rounded-2xl border bg-white p-6 shadow-sm sm:p-8">
        <GuestReviewForm />
      </section>
    </main>
  );
}
