import Link from "next/link";
import type { ReactNode } from "react";

import { SignOutButton } from "@/features/auth/components/sign-out-button";
import { requireUser } from "@/lib/api/server";

export const instant = false;

export default async function DashboardLayout({
  children,
}: {
  children: ReactNode;
}) {
  const user = await requireUser();

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <header className="border-b bg-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 p-5">
          <div>
            <Link href="/dashboard" className="text-lg font-semibold">
              Hotel Review Platform
            </Link>

            <p className="mt-1 text-sm text-slate-600">
              {user.name}
              {user.platformRole === "SUPER_ADMIN" && " · Super admin"}
            </p>
          </div>

          <SignOutButton />
        </div>
      </header>

      <main className="mx-auto max-w-6xl p-6">{children}</main>
    </div>
  );
}
